<script setup lang="ts">
import { Tags, Search, Plus, Check, X, Pencil, Trash2, LoaderCircle } from 'lucide-vue-next';
import { useAppContext } from '@/composables/appContext';
const {
  busy,
  search,
  categoryRows,
  categoryForm,
  categorySearch,
  categoryNameInput,
  visibleCategories,
  newCategory,
  editCategory,
  saveCategory,
  deleteCategory,
} = useAppContext();
</script>

<template>
  <section class="flex-1 overflow-auto p-5 lg:p-8">
    <div class="max-w-6xl mx-auto">
      <div class="knowledge-heading mb-7">
        <div class="lg:hidden">
          <h1 class="text-3xl font-extrabold">Categorias</h1>
          <p class="text-slate-500 mt-1">Organize os assuntos da base de conhecimento.</p>
        </div>
        <div class="knowledge-heading-actions">
          <button class="btn" type="button" @click="newCategory">
            <Plus :size="18" />
            Nova categoria
          </button>
        </div>
      </div>
      <div v-if="!categoryForm" class="category-section">
        <div class="category-toolbar">
          <div class="category-search">
            <Search :size="18" aria-hidden="true" />
            <input
              v-model="categorySearch"
              type="search"
              aria-label="Buscar categorias"
              placeholder="Buscar categorias"
            />
          </div>
          <span class="category-count">
            {{ visibleCategories.length }}
            {{ visibleCategories.length === 1 ? 'categoria' : 'categorias' }}
          </span>
        </div>
        <div v-if="visibleCategories.length" class="category-grid">
          <article
            v-for="category in visibleCategories"
            :key="category._id"
            class="panel category-card"
            :class="{ 'category-card--inactive': category.enabled === false }"
          >
            <div class="category-card-main">
              <span class="category-card-icon"><Tags :size="20" aria-hidden="true" /></span>
              <div class="category-card-copy">
                <h2>{{ category.name }}</h2>
                <span
                  class="category-state"
                  :class="
                    category.enabled === false
                      ? 'category-state--inactive'
                      : 'category-state--active'
                  "
                >
                  {{ category.enabled === false ? 'Inativa' : 'Ativa' }}
                </span>
              </div>
            </div>
            <p class="category-card-description">
              {{
                category.enabled === false
                  ? 'Os tópicos desta categoria estão pausados nas respostas da IA.'
                  : 'Os tópicos desta categoria podem ser usados nas respostas da IA.'
              }}
            </p>
            <div class="knowledge-item-actions">
              <button
                class="text-action text-sm"
                type="button"
                :disabled="busy"
                @click="editCategory(category)"
              >
                <Pencil :size="15" />
                Editar
              </button>
              <button
                class="text-action text-sm danger-link"
                type="button"
                :disabled="busy"
                @click="deleteCategory(category)"
              >
                <Trash2 :size="15" />
                Excluir
              </button>
            </div>
          </article>
        </div>
        <p v-else class="panel category-empty">
          {{
            categoryRows.length
              ? 'Nenhuma categoria corresponde à busca.'
              : 'Ainda não há categorias. Crie a primeira para organizar seus tópicos.'
          }}
        </p>
      </div>
      <form
        v-else
        class="panel knowledge-form category-form p-5 lg:p-7 space-y-4"
        @submit.prevent="saveCategory"
      >
        <h2 class="font-extrabold text-xl">
          {{ categoryForm._id ? 'Editar categoria' : 'Nova categoria' }}
        </h2>
        <div>
          <label for="category-name" class="label">Nome</label>
          <input
            id="category-name"
            ref="categoryNameInput"
            class="field"
            v-model="categoryForm.name"
            required
            maxlength="80"
          />
        </div>
        <label class="category-enabled-control">
          <input v-model="categoryForm.enabled" type="checkbox" />
          <span>
            <strong>Categoria ativa</strong>
            <small>Ao desativar, os tópicos ficam salvos, mas a IA não os usa nas respostas.</small>
          </span>
        </label>
        <div class="knowledge-form-actions">
          <button class="btn btn-light" type="button" @click="categoryForm = null">
            <X :size="17" />
            Cancelar
          </button>
          <button class="btn" type="submit" :disabled="busy" :aria-busy="busy">
            <LoaderCircle v-if="busy" :size="17" class="spin" />
            <Check v-else :size="17" />
            {{ busy ? 'Salvando…' : 'Salvar categoria' }}
          </button>
        </div>
      </form>
    </div>
  </section>
</template>
