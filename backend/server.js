import express from "express";
import cors from "cors";
import session from "express-session";
import SftpClient from "ssh2-sftp-client";
import mongoose from "mongoose";
import bcrypt from "bcrypt";
import File from "./models/File.js";
import fs from "fs";
import path from "path";
import { Readable } from "stream";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// ---------- CONFIG ----------
const config = JSON.parse(fs.readFileSync("./config.json", "utf8"));

// ---------- APP ----------
const app = express();
app.use(cors({ origin: "http://localhost:5173", credentials: true }));
app.use(express.json());
app.use(
  session({
    secret: "une_cle_secrete_au_hasard",
    resave: false,
    saveUninitialized: false,
    cookie: { maxAge: 60 * 60 * 1000 },
  })
);

// ---------- SFTP ----------
const sftp = new SftpClient();

async function ensureSftpConnected() {
  try {
    await sftp.list(".");
  } catch {
    console.log("🔄 Connexion SFTP...");
    await sftp.end().catch(() => {});
    await sftp.connect(config.sftp);
    console.log("✅ SFTP connecté");
  }
}

function normalizeSftpPath(p) {
  if (!p) return "/";
  p = p.replace(/\/+/g, "/");
  if (p.length > 1 && p.endsWith("/")) p = p.slice(0, -1);
  return p;
}

// ---------- MIDDLEWARE AUTH ----------
function isAuthenticated(req, res, next) {
  if (req.session?.user) return next();
  return res.status(401).json({ error: "Non autorisé" });
}

// ---------- UTILISATEURS EN MEMOIRE ----------
const password = 'admin123';
const hash = await bcrypt.hash(password, 10);
console.log(hash);


const USERS = [
  {
    username: "admin",
    // mot de passe : admin123
    passwordHash: hash,
  },
];
// ---------- SYNC SFTP → MONGO AVEC LOG ----------
async function syncSftpToMongo(currentPath = "/") {
  await ensureSftpConnected();
  console.log(`📂 Synchronisation du dossier: ${currentPath}`);

  const items = await sftp.list(currentPath);
  for (const item of items) {
    const fullPath = path.posix.join(currentPath, item.name);
    const doc = {
      name: item.name,
      type: item.type,
      path: fullPath,
      size: item.size,
      modifyTime: item.modifyTime,
    };
    await File.updateOne({ path: doc.path }, { $set: doc }, { upsert: true });
    console.log(`   🔹 ${doc.type === "d" ? "Dossier" : "Fichier"}: ${doc.path}`);

    if (item.type === "d") {
      await syncSftpToMongo(fullPath);
    }
  }
}

// ---------- ROUTES ----------
app.post("/api/login", async (req, res) => {
  const { username, password } = req.body;
  const user = USERS.find((u) => u.username === username);
  if (!user) return res.status(401).json({ error: "Utilisateur inconnu" });

  const match = await bcrypt.compare(password, user.passwordHash);
  if (!match) return res.status(401).json({ error: "Mot de passe incorrect" });

  req.session.user = { username: user.username };
  res.json({ message: "Connecté" });
});

app.post("/api/logout", async (req, res) => {
  req.session.destroy((err) => {
    if (err) return res.status(500).json({ error: "Erreur déconnexion" });
    res.json({ message: "Déconnecté" });
  });
});

// Lister fichiers/dossiers et sync MongoDB
// Charger les fichiers depuis MongoDB
app.get("/api/list", isAuthenticated, async (req, res) => {
  const pathQuery = normalizeSftpPath(req.query.path || "/");

  try {
    // Vérifie si le dossier existe déjà en cache
    let files = await File.find({
      path: { $regex: `^${pathQuery === "/" ? "" : pathQuery}/[^/]+$` }
    }).sort({ type: -1, name: 1 });

    if (files.length === 0) {
      // Si pas de cache, synchronise seulement ce dossier
      await ensureSftpConnected();
      const items = await sftp.list(pathQuery);

      const docs = items.map(item => ({
        name: item.name,
        type: item.type,
        path: path.posix.join(pathQuery, item.name),
        size: item.size,
        modifyTime: item.modifyTime
      }));

      for (const doc of docs) {
        await File.updateOne({ path: doc.path }, { $set: doc }, { upsert: true });
      }

      files = docs;
      console.log(`🔄 Dossier synchronisé depuis SFTP: ${pathQuery}`);
    } else {
      console.log(`📂 Chargé depuis MongoDB: ${pathQuery}`);
    }

    res.json(files);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});



// Télécharger fichier
// Télécharger fichier
app.get("/api/download", isAuthenticated, async (req, res) => {
  const filePath = normalizeSftpPath(req.query.path || "/");
  const fileName = path.basename(filePath);

  try {
    await ensureSftpConnected(); // Toujours se connecter au SFTP

    const buffer = await sftp.get(filePath); // Récupère le fichier réel
    const stream = Readable.from(buffer);

    res.setHeader("Content-Disposition", `attachment; filename="${fileName}"`);
    res.setHeader("Content-Type", "application/octet-stream");
    stream.pipe(res);

    stream.on("end", () => console.log(`⬇️ Fichier téléchargé: ${filePath}`));
  } catch (err) {
    console.error(`❌ Erreur download ${filePath}:`, err.message);
    res.status(500).json({ error: err.message });
  }
});


// ---------- MONGO INIT ----------
mongoose
  .connect(config.mongoUri)
  .then(() => console.log("✅ Connecté à MongoDB Atlas"))
  .catch((err) => console.error("❌ Erreur MongoDB Atlas:", err));

// ---------- SERVIR FRONTEND ----------
app.use(express.static(path.join(__dirname, "../frontend/dist")));
app.get("*", (req, res) =>
  res.sendFile(path.join(__dirname, "../frontend/dist/index.html"))
);

// ---------- FERMETURE SFTP ----------
process.on("SIGINT", async () => {
  console.log("🔌 Fermeture SFTP...");
  await sftp.end();
  process.exit();
});

// ---------- DEMARRAGE ----------
app.listen(config.server.port, () =>
  console.log(`🚀 Serveur sur http://localhost:${config.server.port}`)
);
