<template>
  <div>
    <h2>Explorateur SFTP</h2>

    <!-- Infos du dossier courant -->
    <div class="current-path mb-2">
      <button @click="goUp" :disabled="pathStack.length === 0">⬆ Remonter</button>
      <span>Chemin actuel: {{ currentPath }}</span>
    </div>

    <!-- Liste fichiers / dossiers -->
    <ul>
      <li v-for="file in files" :key="file.name">
        <span v-if="file.type === 'd'" @click="openFolder(file.name)" style="cursor:pointer">📁</span>
        <span v-else>📄</span>
        {{ file.name }} - {{ formatSize(file.size) }} - {{ formatDate(file.modifyTime) }}
        <button v-if="file.type === '-'" @click="downloadFile(file.name)">Télécharger</button>
      </li>
    </ul>

    <div v-if="loading">Chargement...</div>
    <div v-if="error" style="color:red">{{ error }}</div>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import axios from 'axios'

const files = ref([])
const loading = ref(false)
const error = ref(null)
const pathStack = ref([])  // pour navigation
const currentPath = ref('/')

// Fonction pour formater taille
function formatSize(size) {
  if (size < 1024) return size + ' B'
  if (size < 1024*1024) return (size/1024).toFixed(1) + ' KB'
  return (size/1024/1024).toFixed(1) + ' MB'
}

// Fonction pour formater date
function formatDate(timestamp) {
  return new Date(timestamp).toLocaleString()
}

// Charger le contenu d’un dossier
async function loadFolder(path) {
  loading.value = true
  error.value = null
  try {
    const res = await axios.get('/api/list', { params: { path } })
    files.value = res.data
    currentPath.value = path
  } catch(err) {
    error.value = err.message
  } finally {
    loading.value = false
  }
}

// Naviguer dans un dossier
function openFolder(name) {
  pathStack.value.push(currentPath.value)
  const newPath = currentPath.value === '/' ? `/${name}` : `${currentPath.value}/${name}`
  loadFolder(newPath)
}

// Remonter d’un dossier
function goUp() {
  if (pathStack.value.length === 0) return
  const prevPath = pathStack.value.pop()
  loadFolder(prevPath)
}

// Télécharger un fichier
function downloadFile(name) {
  const filePath = currentPath.value === '/' ? `/${name}` : `${currentPath.value}/${name}`
  // Utiliser le port backend directement (ici 3001)
  const backendPort = 3001;
  const url = `http://localhost:${backendPort}/api/download?path=${encodeURIComponent(filePath)}`
  window.open(url, '_blank')
}





// Initialisation
onMounted(() => {
  loadFolder('/')
})
</script>

<style scoped>
ul {
  list-style-type: none;
  padding-left: 0;
}
li {
  margin-bottom: 6px;
}
button {
  margin-left: 8px;
}
</style>
