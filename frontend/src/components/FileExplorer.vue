<template>
  <div class="explorer-container">
    <div v-if="!user" class="login-card">
      <h2>Connexion SFTP</h2>
      <input v-model="username" placeholder="Nom d'utilisateur" />
      <input v-model="password" type="password" placeholder="Mot de passe" />
      <button @click="login">Se connecter</button>
      <p v-if="loginError" class="error">{{ loginError }}</p>
    </div>

    <div v-else class="explorer-card">
      <div class="explorer-header">
        <div class="path-controls">
          <button @click="goUp" :disabled="!pathStack.length" class="btn-icon">⬆</button>
          <span class="path">{{ currentPath }}</span>
        </div>
        <button @click="logout" class="btn-logout">Déconnexion</button>
      </div>

      <div v-if="loading" class="loading">Chargement...</div>
      <div v-else class="file-list">
        <div
          v-for="file in files"
          :key="file.path"
          class="file-item"
          @click="file.type === 'd' && openFolder(file.name)"
        >
          <div class="file-info">
            <span class="file-icon">
              {{ file.type === 'd' ? '📁' : '📄' }}
            </span>
            <div>
              <p class="file-name">{{ file.name }}</p>
              <p class="file-meta">
                {{ formatSize(file.size) }} — {{ formatDate(file.modifyTime) }}
              </p>
            </div>
          </div>

          <button
            v-if="file.type === '-'"
            @click.stop="downloadFile(file.name)"
            class="btn-download"
          >
            ⬇ Télécharger
          </button>
        </div>
      </div>

      <p v-if="error" class="error">{{ error }}</p>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import axios from 'axios'

const files = ref([])
const loading = ref(false)
const error = ref(null)
const pathStack = ref([])
const currentPath = ref('/')
const user = ref(null)

const username = ref('')
const password = ref('')
const loginError = ref(null)

// ---------------- UTILITAIRES ----------------
const formatSize = size => {
  if (!size) return '-'
  if (size < 1024) return size + ' B'
  if (size < 1024*1024) return (size/1024).toFixed(1) + ' KB'
  return (size/1024/1024).toFixed(1) + ' MB'
}

const formatDate = ts => ts ? new Date(ts).toLocaleString() : '-'

const normalizePath = path => {
  path = path.replace(/\/+/g, '/')
  if (path.length > 1 && path.endsWith('/')) path = path.slice(0, -1)
  path = path.replace(/^\/([^/]+)\/\1/, '/$1')
  return path
}

// ---------------- API ----------------
const API = axios.create({
  baseURL: 'http://localhost:3001/api',
  withCredentials: true
})

// ---------------- LOGIN / LOGOUT ----------------
const login = async () => {
  loginError.value = null
  try {
    await API.post('/login', { username: username.value, password: password.value })
    user.value = { username: username.value }
    loadFolder('/')
  } catch (err) {
    loginError.value = err.response?.data?.error || err.message
  }
}

const logout = async () => {
  try {
    await API.post('/logout')
    user.value = null
    files.value = []
    pathStack.value = []
    currentPath.value = '/'
    username.value = ''
    password.value = ''
  } catch {}
}

// ---------------- NAVIGATION ----------------
async function loadFolder(path) {
  currentPath.value = path;
  loading.value = true;
  error.value = null;

  try {
    const res = await API.get("/list", { params: { path } });
    files.value = res.data;
  } catch (err) {
    error.value = err.response?.data?.error || err.message;
  } finally {
    loading.value = false;
  }
}


const openFolder = name => {
  const newPath = currentPath.value === '/' ? `/${name}` : `${currentPath.value}/${name}`
  pathStack.value.push(currentPath.value)
  loadFolder(newPath)
}

const goUp = () => {
  if (!pathStack.value.length) return
  loadFolder(pathStack.value.pop())
}

// ---------------- TELECHARGEMENT ----------------
const downloadFile = async (name) => {
  const filePath = currentPath.value === '/' ? `/${name}` : `${currentPath.value}/${name}`;
  try {
    const res = await API.get('/download', {
      params: { path: filePath },
      responseType: 'blob',
      withCredentials: true, // 👈 session envoyée
    });

    // Vérifie si le serveur a renvoyé un blob vide ou une erreur JSON
    if (res.data.type === "application/json") {
      const reader = new FileReader();
      reader.onload = () => {
        const errMsg = JSON.parse(reader.result)?.error || "Erreur inconnue";
        alert(errMsg);
      };
      reader.readAsText(res.data);
      return;
    }

    const url = window.URL.createObjectURL(new Blob([res.data]));
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', name);
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
  } catch (err) {
    alert(err.response?.data?.error || err.message);
  }
};


// ---------------- INIT ----------------
onMounted(() => {
  if (user.value) loadFolder('/')
})
</script>

<style scoped>
/* --- Layout général --- */
.explorer-container {
  display: flex;
  justify-content: center;
  align-items: center;
  min-height: 100vh;
  background: linear-gradient(135deg, #e0e0e0, #f5f7fa);
  font-family: "Inter", "Poppins", sans-serif;
}

/* --- Carte principale --- */
.login-card,
.explorer-card {
  background: rgba(255, 255, 255, 0.7);
  backdrop-filter: blur(12px);
  border-radius: 20px;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.1);
  padding: 32px;
  width: 600px;
  transition: 0.3s ease;
}

h2 {
  font-weight: 600;
  text-align: center;
  margin-bottom: 24px;
  color: #222;
}

/* --- Login --- */
input {
  display: block;
  width: 100%;
  margin-bottom: 12px;
  padding: 10px 14px;
  border-radius: 10px;
  border: 1px solid #ddd;
  font-size: 15px;
}

button {
  background: #007aff;
  color: white;
  border: none;
  border-radius: 10px;
  padding: 10px 16px;
  cursor: pointer;
  transition: 0.3s;
}

button:hover {
  background: #005fcc;
}

/* --- Header --- */
.explorer-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 20px;
}

.path-controls {
  display: flex;
  align-items: center;
  gap: 10px;
}

.path {
  background: rgba(240, 240, 240, 0.7);
  padding: 6px 12px;
  border-radius: 8px;
  font-size: 14px;
}

.btn-icon {
  background: #f0f0f0;
  border: none;
  padding: 6px 10px;
  border-radius: 8px;
  cursor: pointer;
}

.btn-icon:hover {
  background: #dcdcdc;
}

.btn-logout {
  background: #e74c3c;
  padding: 8px 14px;
}

.btn-logout:hover {
  background: #c0392b;
}

/* --- Liste fichiers --- */
.file-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.file-item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  background: white;
  padding: 12px 16px;
  border-radius: 12px;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.05);
  cursor: pointer;
  transition: 0.2s ease;
}

.file-item:hover {
  transform: translateY(-2px);
  background: #f9f9f9;
}

.file-info {
  display: flex;
  align-items: center;
  gap: 12px;
}

.file-name {
  font-weight: 500;
  color: #333;
}

.file-meta {
  font-size: 12px;
  color: #888;
}

.btn-download {
  background: #10b981;
  font-size: 13px;
}

.btn-download:hover {
  background: #059669;
}

.loading {
  text-align: center;
  color: #555;
  font-weight: 500;
}

.error {
  color: #d33;
  margin-top: 10px;
  text-align: center;
}
</style>
