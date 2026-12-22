<template>
  <div class="search-container" :class="{ 'search-active': isSearchActive }">
    <div class="search-box">
      <div class="search-input-wrapper">
        <span class="search-icon">🔍</span>
        <input
          ref="searchInput"
          v-model="searchQuery"
          @input="handleSearchInput"
          @focus="handleSearchFocus"
          @blur="handleSearchBlur"
          @keydown="handleKeyDown"
          type="text"
          :placeholder="isLoadingMunicipios ? 'Cargando municipios...' : 'Buscar municipio...'"
          class="search-input"
          :disabled="isLoadingMunicipios"
        />
        <button
          v-if="searchQuery"
          @click="clearSearch"
          class="clear-btn"
          title="Limpiar búsqueda"
        >
          ✕
        </button>
      </div>
      
      <!-- Dropdown de resultados -->
      <div 
        v-if="showResults && filteredMunicipios.length > 0" 
        class="search-results"
        ref="resultsContainer"
      >
        <div class="results-header">
          <span class="results-count">{{ filteredMunicipios.length }} resultado{{ filteredMunicipios.length !== 1 ? 's' : '' }}</span>
        </div>
        <div 
          v-for="(municipio, index) in filteredMunicipios" 
          :key="municipio.id"
          class="result-item"
          :class="{ 
            'highlighted': index === selectedIndex,
            'selected': selectedMunicipio?.id === municipio.id 
          }"
          @click="selectMunicipio(municipio)"
          @mouseenter="selectedIndex = index"
        >
          <div class="result-content">
            <span class="municipio-name">{{ municipio.name }}</span>
            <span class="municipio-province">{{ municipio.province }}</span>
          </div>
          <div class="result-actions">
            <span class="action-icon">📍</span>
          </div>
        </div>
      </div>
      
      <!-- Mensaje cuando no hay resultados -->
      <div 
        v-if="showResults && searchQuery && filteredMunicipios.length === 0 && !isLoadingMunicipios" 
        class="no-results"
      >
        <span class="no-results-icon">🔍</span>
        <span class="no-results-text">No se encontraron municipios que coincidan con "{{ searchQuery }}"</span>
      </div>

      <!-- Mensaje de carga -->
      <div 
        v-if="isLoadingMunicipios && showResults" 
        class="loading-state"
      >
        <span class="loading-icon">⏳</span>
        <span class="loading-text">Cargando municipios...</span>
      </div>
      
      <!-- Mensaje de ayuda cuando está vacío -->
      <div 
        v-if="showResults && !searchQuery && !isLoadingMunicipios" 
        class="search-help"
      >
        <div class="help-item">
          <span class="help-icon">🏘️</span>
          <span class="help-text">Busca municipios de Salamanca</span>
        </div>
        <div class="help-item">
          <span class="help-icon">⌨️</span>
          <span class="help-text">Usa las flechas ↑↓ para navegar</span>
        </div>
        <div class="help-item">
          <span class="help-icon">↵</span>
          <span class="help-text">Presiona Enter para seleccionar</span>
        </div>
      </div>
    </div>
  </div>
</template>

<script>
import { ref, computed, onMounted, onUnmounted, nextTick } from 'vue'
import { apiService } from '@/services/apiService'
import { buscarMunicipios } from '@/utils/buscar'

export default {
  name: 'SearchBar',
  emits: ['municipioSelected'],
  setup(props, { emit }) {
    const searchInput = ref(null)
    const resultsContainer = ref(null)
    const searchQuery = ref('')
    const isSearchActive = ref(false)
    const showResults = ref(false)
    const selectedIndex = ref(-1)
    const selectedMunicipio = ref(null)
    const municipios = ref([])
    const isLoadingMunicipios = ref(false)

    // Cargar municipios desde el backend
    const loadMunicipios = async () => {
      try {
        isLoadingMunicipios.value = true
        const data = await apiService.getMunicipiosList()
        municipios.value = data
        console.log(`✅ ${data.length} municipios cargados para búsqueda`)
      } catch (error) {
        console.error('Error cargando municipios:', error)
        // Fallback a lista básica en caso de error
        municipios.value = [
          { id: '37274', name: 'Salamanca', province: 'Salamanca' },
          { id: '37008', name: 'Alba de Tormes', province: 'Salamanca' },
          { id: '37046', name: 'Béjar', province: 'Salamanca' },
          { id: '37107', name: 'Ciudad Rodrigo', province: 'Salamanca' }
        ]
      } finally {
        isLoadingMunicipios.value = false
      }
    }
    
    // Computed para filtrar municipios basado en la búsqueda
    const filteredMunicipios = computed(() => {
      if (!searchQuery.value.trim() || isLoadingMunicipios.value) return []
      
      return buscarMunicipios(municipios.value, searchQuery.value).slice(0, 10) // Limitar a 10 resultados máximo
    })

    // Manejar input de búsqueda
    const handleSearchInput = () => {
      selectedIndex.value = -1
      if (searchQuery.value.trim()) {
        showResults.value = true
      }
    }

    // Manejar focus del input
    const handleSearchFocus = () => {
      isSearchActive.value = true
      showResults.value = true
    }

    // Manejar blur del input (con delay para clicks)
    const handleSearchBlur = () => {
      setTimeout(() => {
        isSearchActive.value = false
        showResults.value = false
        selectedIndex.value = -1
      }, 200)
    }

    // Limpiar búsqueda
    const clearSearch = () => {
      searchQuery.value = ''
      showResults.value = false
      selectedIndex.value = -1
      selectedMunicipio.value = null
      searchInput.value?.focus()
    }

    // Manejar navegación con teclado
    const handleKeyDown = (event) => {
      if (!showResults.value || filteredMunicipios.value.length === 0) return
      // Mientras se compone texto con un IME, las teclas son de la composición (229 cubre Safari)
      if (event.isComposing || event.keyCode === 229) return

      switch (event.key) {
        case 'ArrowDown':
          event.preventDefault()
          selectedIndex.value = Math.min(
            selectedIndex.value + 1, 
            filteredMunicipios.value.length - 1
          )
          scrollToSelected()
          break
        case 'ArrowUp':
          event.preventDefault()
          selectedIndex.value = Math.max(selectedIndex.value - 1, 0)
          scrollToSelected()
          break
        case 'Enter':
          event.preventDefault()
          if (selectedIndex.value >= 0) {
            selectMunicipio(filteredMunicipios.value[selectedIndex.value])
          }
          break
        case 'Escape':
          clearSearch()
          break
      }
    }

    // Scroll al elemento seleccionado
    const scrollToSelected = () => {
      nextTick(() => {
        const container = resultsContainer.value
        if (!container) return

        const selectedElement = container.querySelector('.result-item.highlighted')
        if (selectedElement) {
          selectedElement.scrollIntoView({
            behavior: 'smooth',
            block: 'nearest'
          })
        }
      })
    }

    // Seleccionar municipio
    const selectMunicipio = (municipio) => {
      selectedMunicipio.value = municipio
      searchQuery.value = municipio.name
      showResults.value = false
      isSearchActive.value = false
      
      // Emitir evento con el municipio seleccionado
      emit('municipioSelected', municipio)
      
      console.log('Municipio seleccionado:', municipio)
    }

    // Click fuera para cerrar
    const handleClickOutside = (event) => {
      const searchContainer = event.target.closest('.search-container')
      if (!searchContainer) {
        showResults.value = false
        isSearchActive.value = false
      }
    }

    onMounted(() => {
      loadMunicipios()
      document.addEventListener('click', handleClickOutside)
    })

    onUnmounted(() => {
      document.removeEventListener('click', handleClickOutside)
    })

    return {
      searchInput,
      resultsContainer,
      searchQuery,
      isSearchActive,
      showResults,
      selectedIndex,
      selectedMunicipio,
      filteredMunicipios,
      handleSearchInput,
      handleSearchFocus,
      handleSearchBlur,
      clearSearch,
      handleKeyDown,
      selectMunicipio,
      isLoadingMunicipios,
      loadMunicipios
    }
  }
}
</script>

<style scoped>
/* Va dentro de la barra superior (App.vue): ocupa el espacio central */
.search-container {
  position: relative;
  flex: 1 1 auto;
  min-width: 0;
  max-width: 520px;
  margin: 0 auto;
  z-index: 1500;
}

.search-box {
  position: relative;
  background: var(--bg-secondary);
  border-radius: 12px;
  box-shadow: none;
  backdrop-filter: blur(10px);
  /* Unified border using theme token; var(--border-color) removed for consistency */
  border: 1px solid var(--border-secondary);
  outline: 0;
  overflow: visible; /* el desplegable sale por debajo */
  transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
}

.search-container.search-active .search-box {
  box-shadow: 0 8px 30px rgba(0, 0, 0, 0.25), 0 0 0 2px rgba(var(--primary-color-rgb), 0.3);
  border-color: var(--primary-color);
}

.search-input-wrapper {
  display: flex;
  align-items: center;
  padding: 0 16px;
  min-height: 40px;
}

.search-icon {
  font-size: 1.2em;
  color: var(--text-secondary);
  margin-right: 12px;
  flex-shrink: 0;
}

.search-input {
  flex: 1;
  min-width: 0; /* que encoja en móvil en vez de pisar el selector 2D/3D */
  width: 100%;
  border: none;
  outline: none;
  background: transparent;
  color: var(--text-primary);
  font-size: 1rem;
  font-weight: 500;
  padding: 8px 0;
}

@media (max-width: 767px) {
  .search-input {
    font-size: 16px; /* 16 px evita el zoom automático de iOS al enfocar */
  }

  .search-icon {
    margin-right: 6px;
  }

  .search-input-wrapper {
    padding: 0 10px;
  }
}

.search-input::placeholder {
  color: var(--text-muted);
  font-weight: 400;
}

.clear-btn {
  background: none;
  border: none;
  color: var(--text-secondary);
  cursor: pointer;
  padding: 4px;
  border-radius: 50%;
  width: 24px;
  height: 24px;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all 0.2s ease;
  flex-shrink: 0;
  margin-left: 8px;
}

.clear-btn:hover {
  background: var(--hover-bg);
  color: var(--text-primary);
}

/* Resultados de búsqueda */
/* Desplegables flotantes bajo el buscador (no empujan la barra) */
.no-results,
.loading-state,
.search-help {
  position: absolute;
  top: calc(100% + 6px);
  left: 0;
  right: 0;
  background: var(--bg-primary);
  border: 1px solid var(--border-light);
  border-radius: 12px;
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.18);
}

.search-results {
  position: absolute;
  top: calc(100% + 6px);
  left: 0;
  right: 0;
  max-height: 60vh;
  overflow-y: auto;
  background: var(--bg-primary);
  border: 1px solid var(--border-light);
  border-radius: 12px;
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.18);
}

.results-header {
  padding: 12px 16px 8px;
  border-bottom: 1px solid var(--border-light);
  background: var(--bg-secondary);
}

.results-count {
  font-size: 0.85em;
  color: var(--text-secondary);
  font-weight: 500;
}

.result-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 16px;
  cursor: pointer;
  transition: all 0.2s ease;
  border-bottom: 1px solid var(--border-light);
}

.result-item:last-child {
  border-bottom: none;
}

.result-item:hover,
.result-item.highlighted {
  background: var(--hover-bg);
}

.result-item.selected {
  background: var(--primary-color);
  color: white;
}

.result-item.selected .municipio-name,
.result-item.selected .municipio-province {
  color: white;
}

.result-content {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.municipio-name {
  font-weight: 600;
  color: var(--text-primary);
  font-size: 0.95em;
}

.municipio-province {
  font-size: 0.8em;
  color: var(--text-secondary);
  opacity: 0.8;
}

.result-actions {
  display: flex;
  align-items: center;
  margin-left: 12px;
}

.action-icon {
  font-size: 1.1em;
  opacity: 0.6;
  transition: opacity 0.2s ease;
}

.result-item:hover .action-icon,
.result-item.highlighted .action-icon {
  opacity: 1;
}

/* No hay resultados */
.no-results {
  padding: 24px 16px;
  text-align: center;
  color: var(--text-secondary);
}

.no-results-icon {
  font-size: 2em;
  display: block;
  margin-bottom: 8px;
  opacity: 0.5;
}

.no-results-text {
  font-size: 0.9em;
  line-height: 1.4;
}

/* Estado de carga */
.loading-state {
  padding: 24px 16px;
  text-align: center;
  color: var(--text-secondary);
}

.loading-icon {
  font-size: 2em;
  display: block;
  margin-bottom: 8px;
  opacity: 0.7;
  animation: pulse 1.5s ease-in-out infinite;
}

.loading-text {
  font-size: 0.9em;
  line-height: 1.4;
}

@keyframes pulse {
  0%, 100% { opacity: 0.7; }
  50% { opacity: 1; }
}

/* Ayuda de búsqueda */
.search-help {
  padding: 16px;
  background: var(--bg-secondary);
}

.help-item {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 8px 0;
  font-size: 0.85em;
  color: var(--text-secondary);
}

.help-icon {
  font-size: 1.1em;
  width: 20px;
  text-align: center;
  opacity: 0.7;
}

.help-text {
  line-height: 1.3;
}

/* La barra de desplazamiento usa los colores comunes de global.css (scrollbar-color) */

/* Responsive */
@media (max-width: 480px) {
  .search-box {
    border-radius: 8px;
  }
  
  .search-input-wrapper {
    min-height: 40px;
    padding: 0 10px;
  }
  
  .search-results {
    max-height: 200px;
  }
}

/* Animaciones */
@keyframes fadeInDown {
  from {
    opacity: 0;
    transform: translateY(-10px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

.search-results {
  animation: fadeInDown 0.3s ease;
}

/* Estados de focus */
.search-input:focus {
  outline: none;
  /* subtle glow for accessibility */
  box-shadow: 0 0 0 2px rgba(var(--primary-color-rgb), 0.35);
}

.search-container.search-active .search-icon {
  color: var(--primary-color);
}

/* Mejoras de accesibilidad */
.result-item:focus {
  outline: 2px solid var(--primary-color);
  outline-offset: -2px;
}

.clear-btn:focus {
  outline: 2px solid var(--primary-color);
  outline-offset: 2px;
}
</style>

