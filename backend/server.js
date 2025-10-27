import express from "express";
import cors from "cors";
import SftpClient from "ssh2-sftp-client";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import tmp from "tmp-promise"; // npm i tmp-promise
import mongoose from "mongoose";
import File from "./models/File.js";

const mongoUri = "mongodb+srv://henintsoarabekoto_db_user:piQyi6TrHSdv3Hmw@hentsucluster.zyjku43.mongodb.net/sftpviewer?retryWrites=true&w=majority&appName=hentsucluster";

mongoose.connect(mongoUri)
.then(() => console.log("✅ Connecté à MongoDB Atlas"))
.catch(err => console.error("❌ Erreur MongoDB Atlas:", err));



const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(cors());

const sftp = new SftpClient();
const config = JSON.parse(fs.readFileSync("./config.json", "utf8"));

// Connexion persistante SFTP
async function ensureSftpConnected() {
  try {
    await sftp.list('.'); // test simple
  } catch {
    console.log('🔄 Reconnexion SFTP...');
    await sftp.connect(config.sftp);
  }
}


// --- API ---
// Lister fichiers
// Fonction pour synchroniser un dossier SFTP vers MongoDB
// Fonction de secours pour gérer les erreurs de chemin
async function safeList(sftp, currentPath) {
  try {
    console.log("🔍 Listing SFTP:", currentPath);
    return await sftp.list(currentPath);
  } catch (err) {
    if (err.message.includes("No such file")) {
      const fixed = path.dirname(currentPath);
      console.warn(`⚠️ Chemin invalide (${currentPath}), retentative avec ${fixed}`);
      return await sftp.list(fixed);
    }
    throw err;
  }
}

// Fonction pour synchroniser un dossier SFTP vers MongoDB
async function syncSftpToMongo(currentPath = "/") {
  await ensureSftpConnected();

  const files = await safeList(sftp, currentPath);

const fileDocs = files.map(f => ({
  name: f.name,
  type: f.type,
  path: "/" + path.posix.join(currentPath, f.name).replace(/^\/+/, ""),
  size: f.size,
  modifyTime: f.modifyTime
}));


  for (const doc of fileDocs) {
    await File.updateOne(
      { path: doc.path },
      { $set: doc },
      { upsert: true }
    );
  }

  return fileDocs;
}



// API list
app.get("/api/list", async (req, res) => {
  const pathQuery = req.query.path || "/";
  console.log("📂 Requête liste pour :", pathQuery);
  try {
    let files = await File.find({ path: { $regex: `^${pathQuery}(/|$)` } })
                          .sort({ type: -1, name: 1 });

    if (!files.length) {
      console.log("⚠️ Aucune donnée Mongo, synchronisation SFTP...");
      files = await syncSftpToMongo(pathQuery);
    }

    res.json(files);
  } catch (err) {
    console.error("❌ Erreur dans /api/list:", err);
    res.status(500).json({ error: err.message });
  }
});


// Télécharger fichier (stream)
app.get("/api/download", async (req, res) => {
  const pathQuery = req.query.path;
  try {
    await ensureSftpConnected();
    const fileName = path.basename(pathQuery);

    // Crée un fichier temporaire local
    const tmpFile = await tmp.file();
    await sftp.get(pathQuery, tmpFile.path);

    // Téléchargement via Express
    res.download(tmpFile.path, fileName, async (err) => {
      if (err) console.error("Erreur download:", err);
      await tmpFile.cleanup(); // supprime le fichier temporaire
    });
  } catch (err) {
    console.error('Erreur download:', err);
    res.status(500).json({ error: err.message });
  }
});

// --- Servir frontend buildé ---
app.use(express.static(path.join(__dirname, "../frontend/dist")));

// Toutes les autres routes → index.html
app.get("*", (req, res) => {
  res.sendFile(path.join(__dirname, "../frontend/dist/index.html"));
});

// Fermeture SFTP propre
process.on("SIGINT", async () => {
  console.log("🔌 Fermeture SFTP...");
  await sftp.end();
  process.exit();
});

// Démarrer serveur
app.listen(config.server.port, () =>
  console.log(`🚀 Serveur complet sur http://localhost:${config.server.port}`)
);

app.get("/api/sync", async (req, res) => {
  const pathQuery = req.query.path || "/";
  try {
    const syncedFiles = await syncSftpToMongo(pathQuery);
    res.json({ synced: syncedFiles.length });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});
