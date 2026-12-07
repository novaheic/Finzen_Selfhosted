<template>
  <div class="space-y-6 py-4 relative">
    <!-- Docs link: question mark in top right -->
    <a
      href="https://docs.finzen.org/getting-started/setup#your-budget-categories"
      target="_blank"
      rel="noopener noreferrer"
      class="absolute top-0 right-0 p-1.5 rounded-full text-black/50 dark:text-white/50
             hover:text-black/80 dark:hover:text-white/80 hover:bg-black/5 dark:hover:bg-white/5
             transition-colors"
      title="Help &amp; documentation">
      <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8.228 9c.549-1.165 2.03-2 3.772-2 2.21 0 4 1.343 4 3 0 1.4-1.278 2.575-3.006 2.907-.542.104-.994.54-.994 1.093m0 3h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
      </svg>
    </a>
    <div class="text-center">
      <h2 class="text-2xl font-montserrat font-bold mb-2 text-black dark:text-white">
        Budget Categories
      </h2>
      <p class="text-sm text-black/70 dark:text-white/70">
        Organize your spending with budget categories
      </p>
    </div>

    <!-- Action Buttons -->
    <div class="max-w-md mx-auto space-y-2">
      <!-- Suggest Template Button (full width) -->
      <button
        v-if="nonProtectedCategoryCount <= 1"
        @click="prePopulateCategories"
        :disabled="populating"
        class="w-full px-6 py-3 basic3d-light dark:basic3d-dark
               text-sm font-montserrat font-semibold rounded-lg transition-all duration-300
               flex items-center justify-center gap-2
               disabled:cursor-not-allowed suggest-categories-btn">
        <!-- Animated Sparkle/Magic Icon -->
        <svg
          :class="[
            'w-5 h-5 transition-all duration-300',
            populating ? 'text-yellow-500 dark:text-yellow-400' : 'text-content-secondary'
          ]"
          viewBox="0 0 24 24"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <!-- Sparkle rays (animated when active/populating) -->
          <g v-if="populating" class="animate-spin-slow origin-center">
            <line x1="12" y1="2" x2="12" y2="4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
            <line x1="12" y1="20" x2="12" y2="22" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
            <line x1="4.93" y1="4.93" x2="6.34" y2="6.34" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
            <line x1="17.66" y1="17.66" x2="19.07" y2="19.07" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
            <line x1="2" y1="12" x2="4" y2="12" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
            <line x1="20" y1="12" x2="22" y2="12" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
            <line x1="4.93" y1="19.07" x2="6.34" y2="17.66" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
            <line x1="17.66" y1="6.34" x2="19.07" y2="4.93" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
          </g>
          <!-- Central sparkle/categories icon -->
          <path
            d="M12 2L13.5 8.5L20 10L13.5 11.5L12 18L10.5 11.5L4 10L10.5 8.5L12 2Z"
            :fill="populating ? 'currentColor' : 'none'"
            :stroke="populating ? 'currentColor' : 'currentColor'"
            :stroke-width="populating ? '0' : '1.5'"
            class="transition-all duration-300"
            :transform="populating ? 'translate(0, 1)' : ''"
          />
          <!-- Small sparkles around (appear when populating) -->
          <g v-if="populating" class="animate-pulse">
            <circle cx="8" cy="6" r="1" fill="currentColor" opacity="0.7" />
            <circle cx="16" cy="6" r="1" fill="currentColor" opacity="0.6" />
            <circle cx="8" cy="14" r="1" fill="currentColor" opacity="0.8" />
            <circle cx="16" cy="14" r="1" fill="currentColor" opacity="0.5" />
          </g>
        </svg>
        <span class="transition-all duration-300">
          {{ populating ? 'Creating budget categories...' : 'Suggest Categories' }}
        </span>
      </button>
      
      <!-- Add Category Buttons (side by side) -->
      <div class="flex gap-2">
        <button
          @click="openCategoryModal('master')"
          class="flex-1 px-3 sm:px-6 py-2.5 bg-black dark:bg-white
                 text-white dark:text-black font-montserrat font-semibold text-xs sm:text-sm rounded-lg
                 hover:opacity-90 transition-opacity min-w-0">
          Add Master Category
        </button>
        <button
          @click="openCategoryModal('sub')"
          :disabled="categories.length === 0"
          :title="categories.length === 0 ? 'Create at least 1 master category first' : ''"
          class="flex-1 px-3 sm:px-6 py-2.5 bg-[#F9F9F9] dark:bg-[#111111]
                 text-black dark:text-white font-montserrat font-semibold text-xs sm:text-sm rounded-lg
                 hover:opacity-90 transition-opacity disabled:opacity-50 disabled:cursor-not-allowed min-w-0">
          Add Subcategory
        </button>
      </div>
    </div>

    <!-- Created Categories List -->
    <div v-if="categories.length > 0" class="max-w-md mx-auto space-y-3">
      <div class="flex items-center justify-between">
        <h3 class="font-montserrat font-medium text-sm text-black/70 dark:text-white/70">
          Click to edit or drag to reorder
        </h3>
        <button
          @click="showDeleteAllModal = true"
          class="text-xs text-red-600 dark:text-red-400 font-montserrat font-medium
                 hover:text-red-700 dark:hover:text-red-300 transition-colors">
          Delete All
        </button>
      </div>

      <div>
        <template v-for="(master, masterIndex) in mastersDraggable" :key="master.id">
          <!-- Master Category -->
          <div
            :class="[
              'master-row bg-[#E8E8E8] dark:bg-[#171717] hover:bg-[#E2E2E2] dark:hover:bg-gray-800 transition-colors',
              isCollapsed(master.id) ? 'master-collapsed' : 'master-expanded',
              draggedMaster?.id === master.id ? 'opacity-50' : '',
              hoveredMasterId === master.id && draggedSub && draggedSubParent !== master.id 
                ? (isCollapsed(master.id) 
                    ? 'ring-2 ring-blue-500 dark:ring-blue-400 ring-opacity-50' 
                    : 'master-hover-target') 
                : '',
              isProtectedMaster(master) ? 'cursor-pointer' : 'cursor-move'
            ]"
            :draggable="!isProtectedMaster(master)"
            @click="toggleMasterCollapse(master.id)"
            @dragstart="!isProtectedMaster(master) && onMasterDragStart($event, master)"
            @dragover="onMasterDragOver($event, master)"
            @drop="onMasterDrop($event, master)"
            @dragend="!isProtectedMaster(master) && onDragEnd($event)">
            <div class="flex items-center justify-between px-4 py-3">
              <div class="flex items-center gap-2 flex-1 min-w-0">
                <!-- Drag handle -->
                <span v-if="!isProtectedMaster(master)" class="master-drag-handle cursor-grab text-blue-600 dark:text-blue-400" @click.stop>≡</span>
                <!-- Chevron icon -->
                <svg
                  v-if="(master.children || []).length > 0"
                  :class="['w-4 h-4 transition-transform text-gray-700 dark:text-gray-300 flex-shrink-0', isCollapsed(master.id) ? '' : 'rotate-90']"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  viewBox="0 0 24 24"
                  @click.stop="toggleMasterCollapse(master.id)">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7"/>
                </svg>
                <!-- Category name or edit input -->
                <div class="flex-1 min-w-0">
                  <p
                    v-if="editingInlineId !== master.id"
                    :class="[
                      'font-montserrat font-medium text-[0.83rem] text-gray-700 dark:text-gray-300',
                      isProtectedMaster(master) ? '' : 'cursor-pointer hover:text-blue-600 dark:hover:text-blue-400 transition-colors'
                    ]"
                    @click.stop="!isProtectedMaster(master) && startInlineEdit(master.id, master.name, null)">
                    {{ master.name }}
                  </p>
                  <div v-else class="flex items-center gap-2" @click.stop>
                    <input
                      v-model="inlineEditName"
                      @keyup.enter="saveInlineEdit"
                      @keyup.esc="cancelInlineEdit"
                      @blur="handleBlur"
                      :data-category-id="master.id"
                      type="text"
                      class="flex-1 h-8 px-2 text-sm font-montserrat font-medium
                             bg-white dark:bg-zinc-700 rounded
                             text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                    <p v-if="inlineEditDuplicateError" class="text-xs text-red-600 dark:text-red-400 font-montserrat whitespace-nowrap">
                      Can't create same category twice
                    </p>
                  </div>
                </div>
              </div>
              <div v-if="!isProtectedMaster(master)" class="w-8 flex-shrink-0 flex justify-end relative">
                <button
                  @click.stop="(master.children?.length || 0) > 0 ? showDeleteDisabledTooltip(master.id) : deleteCategory(master.id)"
                  @mousedown.stop
                  :class="[
                    'p-1 rounded transition-colors',
                    (master.children?.length || 0) > 0
                      ? 'text-black/30 dark:text-white/30 cursor-not-allowed'
                      : 'text-black/60 dark:text-white/60 hover:bg-red-50 dark:hover:bg-red-900/20 hover:text-red-600 dark:hover:text-red-400'
                  ]">
                  <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
                <!-- Instant tooltip on click -->
                <div
                  v-if="showDeleteTooltipFor === master.id"
                  class="absolute right-0 top-full mt-1 z-50 px-2 py-1 text-xs font-montserrat text-white bg-gray-800 dark:bg-gray-700 rounded shadow-lg whitespace-nowrap">
                  Delete subcategories first
                </div>
              </div>
              <div v-else class="w-8 flex-shrink-0"></div>
            </div>
          </div>

          <!-- Subcategories -->
          <template v-if="!isCollapsed(master.id)">
            <div
              v-for="(sub, index) in (subsDraggable[master.id] || [])"
              :key="sub.id"
              :class="[
                'sub-row bg-[#E8E8E8] dark:bg-[#171717] hover:bg-[#E2E2E2] dark:hover:bg-gray-800 border-t border-gray-300/30 dark:border-gray-600/30 transition-colors',
                index === (subsDraggable[master.id] || []).length - 1 && isProtectedMaster(master) ? 'last-sub' : '',
                draggedSub?.id === sub.id ? 'opacity-50' : '',
                hoveredMasterId === master.id && draggedSub && draggedSubParent !== master.id && !isCollapsed(master.id)
                  ? 'sub-hover-target'
                  : '',
                isProtectedSub(sub) ? '' : ''
              ]"
              :draggable="!isProtectedSub(sub)"
              @dragstart="!isProtectedSub(sub) && onSubDragStart($event, sub, master.id)"
              @dragover="!isProtectedSub(sub) && onSubDragOver($event, sub, master.id)"
              @drop="!isProtectedSub(sub) && onSubDrop($event, sub, master.id)"
              @dragend="!isProtectedSub(sub) && onDragEnd($event)">
              <div class="flex items-center justify-between px-4 py-2 pl-12">
                <div class="flex items-center gap-2 flex-1 min-w-0">
                  <!-- Drag handle -->
                  <span v-if="!isProtectedSub(sub)" class="sub-drag-handle cursor-grab text-gray-600 dark:text-gray-400" @click.stop>≡</span>
                  <!-- Category name or edit input -->
                  <div class="flex-1 min-w-0">
                    <p
                      v-if="editingInlineId !== sub.id"
                      :class="[
                        'text-[0.83rem] font-semibold opacity-70 text-gray-700 dark:text-gray-300',
                        isProtectedSub(sub) ? '' : 'cursor-pointer hover:opacity-100 hover:text-blue-600 dark:hover:text-blue-400 transition-all'
                      ]"
                      @click.stop="!isProtectedSub(sub) && startInlineEdit(sub.id, sub.name, master.id)">
                      {{ sub.name }}
                    </p>
                    <div v-else class="flex items-center gap-2" @click.stop>
                      <input
                        v-model="inlineEditName"
                        @keyup.enter="saveInlineEdit"
                        @keyup.esc="cancelInlineEdit"
                        @blur="handleBlur"
                        :data-category-id="sub.id"
                        type="text"
                        class="flex-1 h-7 px-2 text-xs font-montserrat font-medium
                               bg-white dark:bg-zinc-700 rounded
                               text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                      <p v-if="inlineEditDuplicateError" class="text-xs text-red-600 dark:text-red-400 font-montserrat whitespace-nowrap">
                        Can't create same category twice
                      </p>
                    </div>
                  </div>
                </div>
                <div v-if="!isProtectedSub(sub)" class="w-8 flex-shrink-0 flex justify-end">
                  <button
                    @click.stop="deleteCategory(sub.id)"
                    @mousedown.stop
                    class="p-1 hover:bg-red-50 dark:hover:bg-red-900/20 rounded
                           transition-colors text-black/60 dark:text-white/60
                           hover:text-red-600 dark:hover:text-red-400">
                    <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                </div>
                <div v-else class="w-8 flex-shrink-0"></div>
              </div>
            </div>

            <!-- Inline Add Subcategory Row (for all masters) -->
            <div
              class="sub-row last-sub bg-[#E8E8E8] dark:bg-[#171717] border-t border-gray-300/30 dark:border-gray-600/30 transition-colors"
              :class="[
                addingSubToMasterId === master.id ? '' : 'hover:bg-[#E2E2E2] dark:hover:bg-gray-800 cursor-pointer',
                hoveredMasterId === master.id && draggedSub && draggedSubParent !== master.id && !isCollapsed(master.id)
                  ? 'sub-hover-target'
                  : ''
              ]"
              @click="addingSubToMasterId !== master.id && startInlineAddSub(master.id)">
              <div class="flex items-center justify-between px-4 py-2 pl-12">
                <div class="flex items-center gap-2 flex-1 min-w-0">
                  <!-- Plus icon (transforms to drag handle after save) -->
                  <span
                    v-if="addingSubToMasterId !== master.id"
                    class="text-gray-400 dark:text-gray-500 text-lg leading-none select-none">+</span>
                  <span
                    v-else
                    class="sub-drag-handle cursor-grab text-gray-600 dark:text-gray-400"
                    @click.stop>≡</span>
                  <!-- Placeholder text or input -->
                  <div class="flex-1 min-w-0">
                    <p
                      v-if="addingSubToMasterId !== master.id"
                      class="text-[0.75rem] font-medium text-gray-400 dark:text-gray-500">
                      Add subcategory...
                    </p>
                    <div v-else class="flex items-center gap-2" @click.stop>
                      <input
                        v-model="newSubName"
                        @keyup.enter="saveInlineAddSub(master.id)"
                        @keyup.esc="cancelInlineAddSub"
                        @blur="handleNewSubBlur(master.id)"
                        :data-add-sub-master="master.id"
                        type="text"
                        placeholder="Subcategory name"
                        class="flex-1 h-7 px-2 text-xs font-montserrat font-medium
                               bg-white dark:bg-zinc-700 rounded
                               text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-500
                               placeholder:text-gray-400 dark:placeholder:text-gray-500"
                      />
                      <p v-if="newSubDuplicateError" class="text-xs text-red-600 dark:text-red-400 font-montserrat whitespace-nowrap">
                        Can't create same category twice
                      </p>
                    </div>
                  </div>
                </div>
                <!-- Cancel button when editing -->
                <div v-if="addingSubToMasterId === master.id" class="w-8 flex-shrink-0 flex justify-end">
                  <button
                    @click.stop="cancelInlineAddSub"
                    @mousedown.stop
                    class="p-1 hover:bg-gray-200 dark:hover:bg-gray-700 rounded
                           transition-colors text-gray-400 dark:text-gray-500
                           hover:text-gray-600 dark:hover:text-gray-300">
                    <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                </div>
                <div v-else class="w-8 flex-shrink-0"></div>
              </div>
            </div>
          </template>
          
          <!-- Spacing between master groups -->
          <div v-if="masterIndex < mastersDraggable.length - 1" class="spacer-row h-3"></div>
        </template>
      </div>
    </div>


    <!-- Skip Option -->
    <div v-if="nonProtectedCategoryCount === 0" class="text-center">
      <button
        @click="showSkipModal = true"
        class="text-sm text-black/50 dark:text-white/50 font-montserrat
               hover:text-black/70 dark:hover:text-white/70
               transition-colors">
        Skip for now →
      </button>
    </div>

    <!-- Full BudgetCategoryModal -->
    <BudgetCategoryModal
      :open="showCategoryModal"
      :masters="categories"
      :edit="editingCategory"
      :initialKind="initialCategoryKind"
      @close="closeCategoryModal"
      @saved="handleCategorySaved"
    />

    <!-- Skip Warning Modal -->
    <SkipWarningModal
      v-if="showSkipModal"
      type="categories"
      @close="showSkipModal = false"
      @confirm="handleSkip"
    />

    <!-- Delete All Warning Modal -->
    <div
      v-if="showDeleteAllModal"
      class="fixed inset-0 flex items-center justify-center bg-black/50 backdrop-blur-sm z-[70] p-4"
      @click.self="showDeleteAllModal = false">
      <div
        class="bg-[#ECECEC] dark:bg-[#1B1B1B] rounded-[15px] w-full max-w-sm p-8 space-y-4">
        <div class="text-center">
          <div class="flex justify-center mb-3">
            <svg
              class="w-12 h-12"
              viewBox="0 0 24 24"
              fill="none"
              xmlns="http://www.w3.org/2000/svg">
              <path
                d="M12 2L2 20H22L12 2Z"
                fill="#EF4444"
                fill-opacity="0.15"/>
              <path
                d="M12 9V13M12 17H12.01"
                stroke="#EF4444"
                stroke-width="2"
                stroke-linecap="round"/>
              <path
                d="M12 2L2 20H22L12 2Z"
                stroke="#EF4444"
                stroke-width="1.5"
                stroke-linejoin="round"/>
            </svg>
          </div>
          <h3 class="text-xl font-montserrat font-bold mb-2 text-black dark:text-white">
            Delete All Categories?
          </h3>
          <p class="text-sm text-black/70 dark:text-white/70">
            This will permanently delete all {{ totalCategoryCount }} categories and cannot be undone.
          </p>
        </div>

        <div class="flex gap-3">
          <button
            @click="showDeleteAllModal = false"
            class="flex-1 px-4 py-2.5 bg-[#F9F9F9] dark:bg-[#111111]
                   text-black/70 dark:text-white/70 font-semibold font-montserrat
                   rounded-lg hover:opacity-90 transition-opacity border-0">
            Cancel
          </button>
          <button
            @click="deleteAllCategories"
            class="flex-1 px-4 py-2.5 bg-red-600 dark:bg-red-500
                   text-white font-semibold font-montserrat
                   rounded-lg hover:opacity-90 transition-opacity border-0">
            Delete All
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, nextTick, watch, onUnmounted } from 'vue'
import { useOnboarding } from '@/composables/useOnboarding'
import { supabaseRequest } from '@/supabase/request'
import BudgetCategoryModal from '@/components/BudgetCategoryModal.vue'
import SkipWarningModal from '@/components/onboarding/SkipWarningModal.vue'
import type { BudgetCategory } from '@/types'
import type { EncryptableField } from '@/utils/encryption'

const { skipCategories, nextStep } = useOnboarding()

const categories = ref<BudgetCategory[]>([])
const showCategoryModal = ref(false)
const showSkipModal = ref(false)
const showDeleteAllModal = ref(false)
const editingCategory = ref<BudgetCategory | null>(null)
const initialCategoryKind = ref<'master' | 'sub' | ''>('')
const populating = ref(false)
const deletingAll = ref(false)

// Inline editing state
const editingInlineId = ref<string | null>(null)
const inlineEditName = ref('')
const inlineEditParentId = ref<string | null>(null)
const inlineEditDuplicateError = ref(false)
const isSavingInline = ref(false)

// Inline add subcategory state
const addingSubToMasterId = ref<string | null>(null)
const newSubName = ref('')
const newSubDuplicateError = ref(false)
const isSavingNewSub = ref(false)

// Tooltip state for disabled delete button
const showDeleteTooltipFor = ref<string | null>(null)
let deleteTooltipTimeout: ReturnType<typeof setTimeout> | null = null

const showDeleteDisabledTooltip = (masterId: string) => {
  showDeleteTooltipFor.value = masterId
  if (deleteTooltipTimeout) clearTimeout(deleteTooltipTimeout)
  deleteTooltipTimeout = setTimeout(() => {
    showDeleteTooltipFor.value = null
  }, 2000)
}

// Collapsible state
const collapsed = ref<Set<string>>(new Set())

// Drag and drop state (always enabled)
const mastersDraggable = ref<BudgetCategory[]>([])
const subsDraggable = ref<Record<string, BudgetCategory[]>>({})
const draggedMaster = ref<BudgetCategory | null>(null)
const draggedSub = ref<BudgetCategory | null>(null)
const draggedSubParent = ref<string | null>(null)
const originalMastersOrder = ref<BudgetCategory[]>([])
const originalSubsOrder = ref<Record<string, BudgetCategory[]>>({})
const dragPreview = ref<HTMLElement | null>(null)
const hoveredMasterId = ref<string | null>(null) // Track which master is being hovered during subcategory drag

// Protected categories: master "Other" and subs "Uncategorized", "Investments", "Savings", "Debts"
const protectedMasterNames = ['other']
const protectedSubNames = ['uncategorized', 'investments', 'savings', 'debts']

// Count total categories (masters + all children)
const totalCategoryCount = computed(() => {
  let count = 0
  for (const master of categories.value) {
    count += 1 // master itself
    if (master.children) {
      count += master.children.length
    }
  }
  return count
})

// Count only non-protected categories (excludes protected masters and subs)
const nonProtectedCategoryCount = computed(() => {
  let count = 0
  for (const master of categories.value) {
    // Count master if not protected
    const masterName = String(master.name || '').toLowerCase()
    if (!master.parent_id && !protectedMasterNames.includes(masterName)) {
      count += 1
    }
    // Count subcategories if not protected
    if (master.children) {
      for (const sub of master.children) {
        const subName = String(sub.name || '').toLowerCase()
        if (!protectedSubNames.includes(subName)) {
          count += 1
        }
      }
    }
  }
  return count
})

// Template categories structure
const templateCategories = [
  {
    master: 'Monthly Bills',
    subcategories: ['Rent', 'Phone', 'Subscriptions']
  },
  {
    master: 'Needs',
    subcategories: ['Groceries', 'Transportation']
  },
  {
    master: 'Wants',
    subcategories: ['Travel', 'Clothing']
  }
]

const prePopulateCategories = async () => {
  populating.value = true
  try {
    const { useAuthStore } = await import('@/stores/auth')
    const auth = useAuthStore()

    if (!auth.user) return

    const { encryption } = await import('@/utils/encryption')

    // Create master categories first
    const masterIds: Record<string, string> = {}
    
    for (let i = 0; i < templateCategories.length; i++) {
      const template = templateCategories[i]
      
      // Build payload with encryption
      const payload: any = {
        user_id: auth.user!.id,
        parent_id: null,
        sort_order: i
      }
      
      // Always encrypt - plaintext columns have been dropped
      try {
        const key = await encryption.getUserKey(auth.user.id)
        payload.name_encrypted = await encryption.encrypt(template.master, key)
        payload.name_hash = await encryption.computeNameHash(template.master, auth.user.id)
      } catch (e) {
        console.error('[BudgetStep] Failed to encrypt master category name:', e)
        throw new Error('Encryption is required but failed')
      }
      
      const result = await supabaseRequest(
        client =>
          client
            .from('budget_categories')
            .insert(payload)
            .select('id')
            .single(),
        { context: 'onboarding.prePopulateMasterCategory', retries: 1 }
      ) as { id: string } | null
      
      if (result && result.id) {
        masterIds[template.master] = result.id
      }
    }

    // Create subcategories
    for (const template of templateCategories) {
      const masterId = masterIds[template.master]
      if (!masterId) continue

      for (let j = 0; j < template.subcategories.length; j++) {
        const subName = template.subcategories[j]
        
        // Build payload with encryption
        const payload: any = {
          user_id: auth.user!.id,
          parent_id: masterId,
          sort_order: j
        }
        
        // Always encrypt - plaintext columns have been dropped
        try {
          const key = await encryption.getUserKey(auth.user.id)
          payload.name_encrypted = await encryption.encrypt(subName, key)
          payload.name_hash = await encryption.computeNameHash(subName, auth.user.id)
        } catch (e) {
          console.error('[BudgetStep] Failed to encrypt subcategory name:', e)
          throw new Error('Encryption is required but failed')
        }
        
        await supabaseRequest(
          client =>
            client
              .from('budget_categories')
              .insert(payload),
          { context: 'onboarding.prePopulateSubcategory', retries: 1 }
        )
      }
    }

    // Reload categories
    await loadCategories()
  } catch (error) {
    console.error('Error pre-populating categories:', error)
  } finally {
    populating.value = false
  }
}

const openCategoryModal = (kind?: 'master' | 'sub') => {
  editingCategory.value = null
  initialCategoryKind.value = kind || ''
  showCategoryModal.value = true
}

const closeCategoryModal = () => {
  showCategoryModal.value = false
  editingCategory.value = null
  initialCategoryKind.value = ''
}

const handleCategorySaved = async () => {
  // Reload categories after save
  await loadCategories()
  closeCategoryModal()
}

const handleSkip = () => {
  skipCategories()
  showSkipModal.value = false
  nextStep()
}

const deleteCategory = async (categoryId: string) => {
  try {
    await supabaseRequest(
      client => client.from('budget_categories').delete().eq('id', categoryId),
      { context: 'onboarding.deleteCategory', retries: 1 }
    )

    // Reload categories
    await loadCategories()
  } catch (error) {
    console.error('Error deleting category:', error)
  }
}

// Inline editing functions
const startInlineEdit = (categoryId: string, currentName: string, parentId: string | null) => {
  // Prevent editing protected categories
  const category = findCategoryById(categoryId)
  if (category && (isProtectedMaster(category) || isProtectedSub(category))) {
    return
  }

  // Cancel any inline add subcategory in progress
  cancelInlineAddSub()

  editingInlineId.value = categoryId
  inlineEditName.value = currentName
  inlineEditParentId.value = parentId
  inlineEditDuplicateError.value = false

  // Focus the input after it's rendered
  nextTick(() => {
    const input = document.querySelector(`input[data-category-id="${categoryId}"]`) as HTMLInputElement
    if (input) {
      input.focus()
      input.select()
    }
  })
}

const cancelInlineEdit = () => {
  editingInlineId.value = null
  inlineEditName.value = ''
  inlineEditParentId.value = null
  inlineEditDuplicateError.value = false
}

const handleBlur = () => {
  // Use a small timeout to allow click events on buttons to fire first
  setTimeout(() => {
    if (editingInlineId.value) {
      saveInlineEdit()
    }
  }, 200)
}

const checkDuplicateInline = (categoryName: string, categoryId: string, parentId: string | null): boolean => {
  const nameLower = categoryName.trim().toLowerCase()
  
  if (parentId === null) {
    // Master category - check against all master categories
    return categories.value.some(
      master => master.name.toLowerCase() === nameLower && 
                !master.parent_id &&
                master.id !== categoryId
    )
  } else {
    // Subcategory - check against subcategories of the same master
    const master = categories.value.find(m => m.id === parentId)
    if (!master) return false
    
    const children = master.children || []
    return children.some(
      child => child.name.toLowerCase() === nameLower &&
               child.id !== categoryId
    )
  }
}

const saveInlineEdit = async () => {
  if (!editingInlineId.value || isSavingInline.value) return
  
  const newName = inlineEditName.value.trim()
  
  // Validate name is not empty
  if (!newName) {
    cancelInlineEdit()
    return
  }
  
  // Check for duplicates
  if (checkDuplicateInline(newName, editingInlineId.value, inlineEditParentId.value)) {
    inlineEditDuplicateError.value = true
    return
  }
  
  // Only update if name changed
  const category = findCategoryById(editingInlineId.value)
  if (category && category.name === newName) {
    cancelInlineEdit()
    return
  }
  
  isSavingInline.value = true
  try {
    const { useAuthStore } = await import('@/stores/auth')
    const auth = useAuthStore()
    
    if (!auth.user) return
    
    // Build payload with encryption (always required)
    const payload: any = {}
    
    const { encryption } = await import('@/utils/encryption')
    try {
      const key = await encryption.getUserKey(auth.user.id)
      payload.name_encrypted = await encryption.encrypt(newName, key)
      payload.name_hash = await encryption.computeNameHash(newName, auth.user.id)
    } catch (e) {
      console.error('[BudgetStep] Failed to encrypt category name:', e)
      throw new Error('Encryption is required but failed')
    }
    
    await supabaseRequest(
      client => client
        .from('budget_categories')
        .update(payload)
        .eq('id', editingInlineId.value),
      { context: 'onboarding.updateCategoryInline', retries: 1 }
    )
    
    // Reload categories to get updated data
    await loadCategories()
    cancelInlineEdit()
  } catch (error: any) {
    console.error('Error updating category:', error)
    
    // Check if it's a duplicate constraint error
    const errorMessage = error?.message || ''
    const errorCode = error?.code || ''
    
    if (errorCode === '23505' || errorMessage.includes('unique_user_category_name') || errorMessage.includes('budget_categories_user_parent_name_hash_active_key') || errorMessage.includes('duplicate')) {
      inlineEditDuplicateError.value = true
    } else {
      cancelInlineEdit()
    }
  } finally {
    isSavingInline.value = false
  }
}

const findCategoryById = (categoryId: string): BudgetCategory | null => {
  for (const master of categories.value) {
    if (master.id === categoryId) return master
    if (master.children) {
      const child = master.children.find(c => c.id === categoryId)
      if (child) return child
    }
  }
  return null
}

// Inline add subcategory functions
const startInlineAddSub = (masterId: string) => {
  // Cancel any existing inline edit
  cancelInlineEdit()

  addingSubToMasterId.value = masterId
  newSubName.value = ''
  newSubDuplicateError.value = false

  // Focus the input after it's rendered
  nextTick(() => {
    const input = document.querySelector(`input[data-add-sub-master="${masterId}"]`) as HTMLInputElement
    if (input) {
      input.focus()
    }
  })
}

const cancelInlineAddSub = () => {
  addingSubToMasterId.value = null
  newSubName.value = ''
  newSubDuplicateError.value = false
}

const handleNewSubBlur = (masterId: string) => {
  // Use a small timeout to allow click events on buttons to fire first
  setTimeout(() => {
    if (addingSubToMasterId.value === masterId) {
      saveInlineAddSub(masterId)
    }
  }, 200)
}

const checkDuplicateNewSub = (categoryName: string, parentId: string): boolean => {
  const nameLower = categoryName.trim().toLowerCase()

  const master = categories.value.find(m => m.id === parentId)
  if (!master) return false

  const children = master.children || []
  return children.some(child => child.name.toLowerCase() === nameLower)
}

const saveInlineAddSub = async (masterId: string) => {
  if (addingSubToMasterId.value !== masterId || isSavingNewSub.value) return

  const name = newSubName.value.trim()

  // If name is empty, just cancel
  if (!name) {
    cancelInlineAddSub()
    return
  }

  // Check for duplicates
  if (checkDuplicateNewSub(name, masterId)) {
    newSubDuplicateError.value = true
    return
  }

  isSavingNewSub.value = true
  try {
    const { useAuthStore } = await import('@/stores/auth')
    const auth = useAuthStore()

    if (!auth.user) return

    // Get sort_order for new subcategory (append to end)
    const existingSubs = subsDraggable.value[masterId] || []
    const sortOrder = (existingSubs.length + 1) * 10

    // Build payload with encryption (always required)
    const payload: any = {
      user_id: auth.user.id,
      parent_id: masterId,
      sort_order: sortOrder
    }

    const { encryption } = await import('@/utils/encryption')
    try {
      const key = await encryption.getUserKey(auth.user.id)
      payload.name_encrypted = await encryption.encrypt(name, key)
      payload.name_hash = await encryption.computeNameHash(name, auth.user.id)
    } catch (e) {
      console.error('[BudgetStep] Failed to encrypt subcategory name:', e)
      throw new Error('Encryption is required but failed')
    }

    await supabaseRequest(
      client => client
        .from('budget_categories')
        .insert(payload),
      { context: 'onboarding.addSubcategoryInline', retries: 1 }
    )

    // Reload categories to get updated data
    await loadCategories()
    cancelInlineAddSub()
  } catch (error: any) {
    console.error('Error adding subcategory:', error)

    // Check if it's a duplicate constraint error
    const errorMessage = error?.message || ''
    const errorCode = error?.code || ''

    if (errorCode === '23505' || errorMessage.includes('unique_user_category_name') || errorMessage.includes('budget_categories_user_parent_name_hash_active_key') || errorMessage.includes('duplicate')) {
      newSubDuplicateError.value = true
    } else {
      cancelInlineAddSub()
    }
  } finally {
    isSavingNewSub.value = false
  }
}

const deleteAllCategories = async () => {
  deletingAll.value = true
  try {
    const { useAuthStore } = await import('@/stores/auth')
    const auth = useAuthStore()

    if (!auth.user) return

    // Delete all categories for the user (cascade will handle children)
    await supabaseRequest(
      client => client.from('budget_categories').delete().eq('user_id', auth.user!.id),
      { context: 'onboarding.deleteAllCategories', retries: 1 }
    )

    // Reload categories (will be empty now)
    await loadCategories()
    showDeleteAllModal.value = false
  } catch (error) {
    console.error('Error deleting all categories:', error)
  } finally {
    deletingAll.value = false
  }
}

const loadCategories = async () => {
  try {
    const { useAuthStore } = await import('@/stores/auth')
    const auth = useAuthStore()

    if (!auth.user) return

    let result = await supabaseRequest(
      client =>
        client
          .from('budget_categories')
          .select(`
            id,
            name_encrypted,
            name_hash,
            parent_id,
            user_id,
            sort_order,
            created_at,
            children:budget_categories!parent_id(id, name_encrypted, name_hash, parent_id, user_id, sort_order, created_at)
          `)
          .eq('user_id', auth.user!.id)
          .is('parent_id', null)
          .order('sort_order', { ascending: true }),
      { context: 'onboarding.loadCategories', retries: 1 }
    )

    if (result) {
      // Decrypt category names
      const { encryption } = await import('@/utils/encryption')
      if (result.length > 0) {
        try {
          const fieldsToDecrypt: EncryptableField[] = ['category_name']
          // Decrypt master categories
          const decryptedMasters = await encryption.decryptBatch(
            result as unknown as Record<string, unknown>[],
            fieldsToDecrypt,
            auth.user.id
          )
          result = decryptedMasters as any
          
          // Decrypt children for each master
          if (result) {
            for (const master of result) {
              if (master.children && Array.isArray(master.children) && master.children.length > 0) {
                const decryptedChildren = await encryption.decryptBatch(
                  master.children as unknown as Record<string, unknown>[],
                  fieldsToDecrypt,
                  auth.user.id
                )
                master.children = decryptedChildren as any
              }
            }
          }
        } catch (decryptErr) {
          console.error('[Encryption] Failed to decrypt category names in onboarding, falling back to plaintext:', decryptErr)
        }
      }
      
      categories.value = result as unknown as BudgetCategory[]
      
      // Sort subcategories by sort_order for each master
      categories.value.forEach((m) => {
        if (m.children && Array.isArray(m.children)) {
          m.children.sort((a: any, b: any) => {
            const aOrder = a.sort_order ?? 0
            const bOrder = b.sort_order ?? 0
            return aOrder - bOrder
          })
        }
      })
      
      // Update count based on master categories
      const masterCount = categories.value.filter(c => !c.parent_id).length
      const { onboardingData } = useOnboarding()
      onboardingData.value.masterCategoriesCreated = masterCount
      
      // Update draggable arrays
      mastersDraggable.value = [...categories.value]
      const map: Record<string, BudgetCategory[]> = {}
      categories.value.forEach((m) => {
        const subs = m.children || []
        map[m.id] = [...subs]
      })
      subsDraggable.value = map
    }
  } catch (error) {
    console.error('Error loading categories:', error)
  }
}

const isProtectedMaster = (c: BudgetCategory) => {
  if (c.parent_id) return false
  const name = String(c.name || '').toLowerCase()
  return protectedMasterNames.includes(name)
}
const isProtectedSub = (c: BudgetCategory) => {
  if (!c?.parent_id) return false
  const name = String(c.name || '').toLowerCase()
  return protectedSubNames.includes(name)
}

// Collapsible functions
const isCollapsed = (id: string) => collapsed.value.has(id)
const toggleMasterCollapse = (id: string) => {
  if (collapsed.value.has(id)) {
    collapsed.value.delete(id)
  } else {
    collapsed.value.add(id)
  }
}

// Watch categories to update draggable arrays
watch(categories, () => {
  mastersDraggable.value = [...categories.value]
  const map: Record<string, BudgetCategory[]> = {}
  categories.value.forEach((m) => {
    const subs = (m.children || []).slice() // Create a copy
    // Ensure subcategories are sorted by sort_order
    subs.sort((a: any, b: any) => {
      const aOrder = a.sort_order ?? 0
      const bOrder = b.sort_order ?? 0
      return aOrder - bOrder
    })
    map[m.id] = subs
  })
  subsDraggable.value = map
}, { immediate: true, deep: true })

// Master drag handlers
const onMasterDragStart = (e: DragEvent, master: BudgetCategory) => {
  // Prevent dragging protected categories
  if (isProtectedMaster(master)) {
    e.preventDefault()
    return
  }
  
  draggedMaster.value = master
  e.dataTransfer!.effectAllowed = 'move'
  e.dataTransfer!.setData('text/html', 'master')
  
  // Save original order
  originalMastersOrder.value = [...mastersDraggable.value]
  originalSubsOrder.value = { ...subsDraggable.value }
  
  // Hide default drag image
  const emptyImg = new Image()
  emptyImg.src = 'data:image/gif;base64,R0lGODlhAQABAIAAAAUEBAAAACwAAAAAAQABAAACAkQBADs='
  e.dataTransfer!.setDragImage(emptyImg, 0, 0)
  
  // Subtle haptic feedback on mobile
  if (navigator.vibrate) {
    navigator.vibrate(8)
  }
  
  // Create simple drag preview with initial position
  // Use event coordinates if available, otherwise use element position
  let initialX = e.clientX || 0
  let initialY = e.clientY || 0
  if (!initialX || !initialY) {
    const target = e.target as HTMLElement
    if (target) {
      const rect = target.getBoundingClientRect()
      initialX = rect.left + rect.width / 2
      initialY = rect.top + rect.height / 2
    }
  }
  createSimpleDragPreview(master, initialX, initialY)
  document.addEventListener('dragover', updateDragPreviewPosition)
  document.addEventListener('touchmove', updateDragPreviewPositionTouch)
}

const createSimpleDragPreview = (master: BudgetCategory, initialX: number = 0, initialY: number = 0) => {
  const isDark = document.documentElement.classList.contains('dark')
  const rowBg = isDark ? '#171717' : '#E8E8E8'
  const textColor = isDark ? '#d1d5db' : '#374151'
  const dragHandleColor = isDark ? '#60a5fa' : '#3b82f6'
  
  const container = document.createElement('div')
  Object.assign(container.style, {
    position: 'fixed',
    top: `${initialY}px`,
    left: `${initialX}px`,
    backgroundColor: rowBg,
    borderRadius: '8px',
    boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.15), 0 10px 10px -5px rgba(0, 0, 0, 0.08)',
    fontFamily: 'Montserrat, ui-sans-serif, system-ui, sans-serif',
    fontSize: '13.28px',
    zIndex: '9999',
    pointerEvents: 'none',
    transform: 'translate(-20px, -10px)',
    padding: '12px 16px',
    minWidth: '200px',
    color: textColor,
    fontWeight: '600'
  })
  
  const dragIcon = document.createElement('span')
  Object.assign(dragIcon.style, { color: dragHandleColor, marginRight: '8px' })
  dragIcon.textContent = '≡'
  
  const nameSpan = document.createElement('span')
  nameSpan.textContent = String(master.name ?? '')
  
  container.appendChild(dragIcon)
  container.appendChild(nameSpan)
  
  dragPreview.value = container
  document.body.appendChild(container)
}

const updateDragPreviewPosition = (e: DragEvent) => {
  if (dragPreview.value && e.clientX && e.clientY) {
    dragPreview.value.style.left = `${e.clientX}px`
    dragPreview.value.style.top = `${e.clientY}px`
  }
}

const updateDragPreviewPositionTouch = (e: TouchEvent) => {
  if (dragPreview.value && e.touches && e.touches[0]) {
    dragPreview.value.style.left = `${e.touches[0].clientX}px`
    dragPreview.value.style.top = `${e.touches[0].clientY}px`
  }
}

const onMasterDragOver = (e: DragEvent, targetMaster: BudgetCategory) => {
  // Handle subcategory being dragged onto a master category
  if (draggedSub.value) {
    // Prevent dropping protected subcategories or on protected masters
    if (isProtectedSub(draggedSub.value) || isProtectedMaster(targetMaster)) {
      hoveredMasterId.value = null
      return
    }
    
    e.preventDefault()
    e.dataTransfer!.dropEffect = 'move'
    
    // Don't allow dropping on the same parent (no-op)
    if (draggedSubParent.value === targetMaster.id) {
      hoveredMasterId.value = null
      return
    }
    
    // Visual feedback: track which master is being hovered
    hoveredMasterId.value = targetMaster.id
    return
  }
  
  // Clear hover state when not dragging a subcategory
  hoveredMasterId.value = null
  
  // Handle master category being dragged
  if (!draggedMaster.value) return
  
  // Prevent dragging protected categories or dropping on protected categories
  if (isProtectedMaster(draggedMaster.value) || isProtectedMaster(targetMaster)) {
    return
  }
  
  e.preventDefault()
  e.dataTransfer!.dropEffect = 'move'
  
  if (draggedMaster.value.id === targetMaster.id) return
  
  const targetRect = (e.currentTarget as HTMLElement).getBoundingClientRect()
  const midpoint = targetRect.top + targetRect.height / 2
  const insertAfter = e.clientY > midpoint
  
  const draggedIndex = mastersDraggable.value.findIndex(m => m.id === draggedMaster.value!.id)
  const targetIndex = mastersDraggable.value.findIndex(m => m.id === targetMaster.id)
  
  if (draggedIndex === -1 || targetIndex === -1) return
  
  let newIndex = insertAfter ? targetIndex + 1 : targetIndex
  if (draggedIndex < targetIndex && insertAfter) newIndex--
  
  if (newIndex !== draggedIndex && newIndex >= 0 && newIndex <= mastersDraggable.value.length) {
    const newList = [...mastersDraggable.value]
    const [movedItem] = newList.splice(draggedIndex, 1)
    newList.splice(newIndex, 0, movedItem)
    mastersDraggable.value = newList
    
    // Update subcategories order to match
    const newSubsOrder: Record<string, BudgetCategory[]> = {}
    newList.forEach((m) => {
      if (originalSubsOrder.value[m.id]) {
        newSubsOrder[m.id] = [...originalSubsOrder.value[m.id]]
      }
    })
    subsDraggable.value = newSubsOrder
  }
}

const onMasterDrop = async (e: DragEvent, targetMaster: BudgetCategory) => {
  e.preventDefault()
  hoveredMasterId.value = null
  
  // Handle subcategory being dropped on a master category
  if (draggedSub.value && draggedSubParent.value !== targetMaster.id) {
    // Append to end of the target master's subcategories
    await moveSubToMaster(draggedSub.value.id, targetMaster.id)
    return
  }
  
  // Handle master category reordering
  if (draggedMaster.value) {
    await onMastersReorder()
  }
}

// Subcategory drag handlers
const onSubDragStart = (e: DragEvent, sub: BudgetCategory, parentId: string) => {
  // Prevent dragging protected categories
  if (isProtectedSub(sub)) {
    e.preventDefault()
    return
  }
  
  draggedSub.value = sub
  draggedSubParent.value = parentId
  e.dataTransfer!.effectAllowed = 'move'
  e.dataTransfer!.setData('text/html', 'sub')
  
  // Save original order
  originalMastersOrder.value = [...mastersDraggable.value]
  originalSubsOrder.value = { ...subsDraggable.value }
  
  // Hide default drag image
  const emptyImg = new Image()
  emptyImg.src = 'data:image/gif;base64,R0lGODlhAQABAIAAAAUEBAAAACwAAAAAAQABAAACAkQBADs='
  e.dataTransfer!.setDragImage(emptyImg, 0, 0)
  
  // Subtle haptic feedback on mobile
  if (navigator.vibrate) {
    navigator.vibrate(8)
  }
  
  // Create simple drag preview with initial position
  // Use event coordinates if available, otherwise use element position
  let initialX = e.clientX || 0
  let initialY = e.clientY || 0
  if (!initialX || !initialY) {
    const target = e.target as HTMLElement
    if (target) {
      const rect = target.getBoundingClientRect()
      initialX = rect.left + rect.width / 2
      initialY = rect.top + rect.height / 2
    }
  }
  createSimpleSubDragPreview(sub, initialX, initialY)
  document.addEventListener('dragover', updateDragPreviewPosition)
  document.addEventListener('touchmove', updateDragPreviewPositionTouch)
}

const createSimpleSubDragPreview = (sub: BudgetCategory, initialX: number = 0, initialY: number = 0) => {
  const isDark = document.documentElement.classList.contains('dark')
  const rowBg = isDark ? '#171717' : '#E8E8E8'
  const textColor = isDark ? '#9ca3af' : '#6b7280'
  const subDragHandleColor = isDark ? '#9ca3af' : '#6b7280'
  
  const container = document.createElement('div')
  Object.assign(container.style, {
    position: 'fixed',
    top: `${initialY}px`,
    left: `${initialX}px`,
    backgroundColor: rowBg,
    borderRadius: '8px',
    boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.15), 0 10px 10px -5px rgba(0, 0, 0, 0.08)',
    fontFamily: 'Montserrat, ui-sans-serif, system-ui, sans-serif',
    fontSize: '13.28px',
    zIndex: '9999',
    pointerEvents: 'none',
    transform: 'translate(-20px, -10px)',
    padding: '8px 16px',
    minWidth: '200px',
    color: textColor,
    fontWeight: '600',
    opacity: '0.7'
  })
  
  const dragIcon = document.createElement('span')
  Object.assign(dragIcon.style, { color: subDragHandleColor, marginRight: '8px' })
  dragIcon.textContent = '≡'
  
  const nameSpan = document.createElement('span')
  nameSpan.textContent = String(sub.name ?? '')
  
  container.appendChild(dragIcon)
  container.appendChild(nameSpan)
  
  dragPreview.value = container
  document.body.appendChild(container)
}

const onSubDragOver = (e: DragEvent, targetSub: BudgetCategory, parentId: string) => {
  if (!draggedSub.value) {
    hoveredMasterId.value = null
    return
  }
  
  // Prevent dragging protected categories or dropping on protected categories
  if (isProtectedSub(draggedSub.value) || isProtectedSub(targetSub)) {
    hoveredMasterId.value = null
    return
  }
  
  e.preventDefault()
  e.dataTransfer!.dropEffect = 'move'
  
  if (draggedSub.value.id === targetSub.id) return
  
  // If moving to a different parent, track the hovered master for visual feedback
  if (draggedSubParent.value !== parentId) {
    hoveredMasterId.value = parentId
    return
  }
  
  // Clear hover state when dragging within same parent
  hoveredMasterId.value = null
  
  // Same parent - handle reordering
  const targetRect = (e.currentTarget as HTMLElement).getBoundingClientRect()
  const midpoint = targetRect.top + targetRect.height / 2
  const insertAfter = e.clientY > midpoint
  
  const subList = subsDraggable.value[parentId] || []
  const draggedIndex = subList.findIndex(s => s.id === draggedSub.value!.id)
  const targetIndex = subList.findIndex(s => s.id === targetSub.id)
  
  if (draggedIndex === -1 || targetIndex === -1) return
  
  let newIndex = insertAfter ? targetIndex + 1 : targetIndex
  if (draggedIndex < targetIndex && insertAfter) newIndex--
  
  if (newIndex !== draggedIndex && newIndex >= 0 && newIndex <= subList.length) {
    const newList = [...subList]
    const [movedItem] = newList.splice(draggedIndex, 1)
    newList.splice(newIndex, 0, movedItem)
    subsDraggable.value[parentId] = newList
  }
}

const onSubDrop = async (e: DragEvent, targetSub: BudgetCategory, parentId: string) => {
  e.preventDefault()
  hoveredMasterId.value = null
  
  if (!draggedSub.value) return
  
  // If moving to a different parent, move the subcategory
  if (draggedSubParent.value !== parentId) {
    // Determine the position in the new parent based on drop position
    const targetRect = (e.currentTarget as HTMLElement).getBoundingClientRect()
    const midpoint = targetRect.top + targetRect.height / 2
    const insertAfter = e.clientY > midpoint
    
    const targetSubList = subsDraggable.value[parentId] || []
    const targetIndex = targetSubList.findIndex(s => s.id === targetSub.id)
    
    await moveSubToMaster(draggedSub.value.id, parentId, insertAfter ? targetIndex + 1 : targetIndex)
    return
  }
  
  // Same parent - just reorder
  await onSubsReorder(parentId)
}

const onDragEnd = (e: DragEvent) => {
  // If drag was cancelled, restore original order
  if (e.dataTransfer?.dropEffect === 'none') {
    mastersDraggable.value = [...originalMastersOrder.value]
    subsDraggable.value = { ...originalSubsOrder.value }
  }
  
  draggedMaster.value = null
  draggedSub.value = null
  draggedSubParent.value = null
  hoveredMasterId.value = null
  
  // Clean up floating preview
  if (dragPreview.value) {
    document.body.removeChild(dragPreview.value)
    dragPreview.value = null
  }
  
  // Remove mouse tracking
  document.removeEventListener('dragover', updateDragPreviewPosition)
  document.removeEventListener('touchmove', updateDragPreviewPositionTouch)
  
  // Clear original orders
  originalMastersOrder.value = []
  originalSubsOrder.value = {}
}

// Reorder functions
const onMastersReorder = async () => {
  const list = mastersDraggable.value.length > 0 ? mastersDraggable.value : categories.value
  const orderedIds = list.map(m => m.id)
  
  try {
    // Update sort_order in database
    await Promise.all(orderedIds.map((id, idx) =>
      supabaseRequest(
        client => client.from('budget_categories').update({ sort_order: (idx + 1) * 10 }).eq('id', id),
        { context: 'onboarding.reorderMasters', retries: 1 }
      )
    ))
    
    // Reload categories to get updated order
    await loadCategories()
  } catch (error) {
    console.error('Error reordering masters:', error)
  }
}

const onSubsReorder = async (parentId: string) => {
  const list = subsDraggable.value[parentId] || []
  const orderedIds = list.map(s => s.id)
  
  try {
    // Update sort_order in database
    await Promise.all(orderedIds.map((id, idx) =>
      supabaseRequest(
        client => client.from('budget_categories').update({ sort_order: (idx + 1) * 10 }).eq('id', id),
        { context: 'onboarding.reorderSubs', retries: 1 }
      )
    ))
    
    // Reload categories to get updated order
    await loadCategories()
  } catch (error) {
    console.error('Error reordering subcategories:', error)
  }
}

// Move a subcategory to a different master category
const moveSubToMaster = async (subId: string, newParentId: string, insertIndex?: number) => {
  try {
    const { useAuthStore } = await import('@/stores/auth')
    const auth = useAuthStore()
    
    if (!auth.user) return
    
    // Get the current subcategory
    const sub = findCategoryById(subId)
    if (!sub || !sub.parent_id) return
    
    const oldParentId = sub.parent_id
    
    // If moving to the same parent, do nothing
    if (oldParentId === newParentId) return
    
    // Get the target master's subcategories to determine sort_order
    const targetSubs = subsDraggable.value[newParentId] || []
    
    let newSortOrder: number
    if (insertIndex !== undefined && insertIndex >= 0 && insertIndex <= targetSubs.length) {
      // Insert at specific position
      if (insertIndex === 0) {
        newSortOrder = 5 // Before first item
      } else if (insertIndex >= targetSubs.length) {
        newSortOrder = (targetSubs.length + 1) * 10 // After last item
      } else {
        // Between two items
        const prevOrder = targetSubs[insertIndex - 1]?.sort_order ?? 0
        const nextOrder = targetSubs[insertIndex]?.sort_order ?? (insertIndex + 1) * 10
        newSortOrder = Math.floor((prevOrder + nextOrder) / 2)
      }
    } else {
      // Append to end
      newSortOrder = (targetSubs.length + 1) * 10
    }
    
    // Update the subcategory's parent_id and sort_order
    await supabaseRequest(
      client => client
        .from('budget_categories')
        .update({ 
          parent_id: newParentId,
          sort_order: newSortOrder
        })
        .eq('id', subId),
      { context: 'onboarding.moveSubToMaster', retries: 1 }
    )
    
    // Update local state optimistically
    // Remove from old parent
    if (subsDraggable.value[oldParentId]) {
      subsDraggable.value[oldParentId] = subsDraggable.value[oldParentId].filter(s => s.id !== subId)
    }
    
    // Add to new parent
    if (!subsDraggable.value[newParentId]) {
      subsDraggable.value[newParentId] = []
    }
    
    const updatedSub = { ...sub, parent_id: newParentId, sort_order: newSortOrder }
    if (insertIndex !== undefined && insertIndex >= 0 && insertIndex <= targetSubs.length) {
      subsDraggable.value[newParentId].splice(insertIndex, 0, updatedSub)
    } else {
      subsDraggable.value[newParentId].push(updatedSub)
    }
    
    // Reload categories to get updated structure
    await loadCategories()
  } catch (error) {
    console.error('Error moving subcategory to master:', error)
    // Reload on error to restore correct state
    await loadCategories()
  }
}

// Load categories on mount
onMounted(async () => {
  await loadCategories()
})

onUnmounted(() => {
  // Clean up drag preview if still exists
  if (dragPreview.value) {
    try {
      document.body.removeChild(dragPreview.value)
    } catch {}
    dragPreview.value = null
  }
  document.removeEventListener('dragover', updateDragPreviewPosition)
  document.removeEventListener('touchmove', updateDragPreviewPositionTouch)
})
</script>

<style scoped>
/* Master and sub rows - matching Budget.vue styling */
.master-row,
.sub-row {
  transition: background-color 0.15s ease, transform 0.2s ease, opacity 0.2s ease;
}

.master-row {
  position: relative;
}

.master-row.master-collapsed {
  border-radius: 0.5rem;
}

.master-row.master-expanded {
  border-radius: 0.5rem 0.5rem 0 0;
}

.sub-row.last-sub {
  border-radius: 0 0 0.5rem 0.5rem;
}

/* Drag handle styling */
.master-drag-handle,
.sub-drag-handle {
  user-select: none;
  font-size: 1.2rem;
  line-height: 1;
}

/* Drag and drop visual feedback */
div[draggable="true"]:active {
  cursor: grabbing;
}

/* Spacer rows - invisible spacing between cards */
.spacer-row {
  pointer-events: none;
}

/* Light mode overrides */
html:not(.dark) .master-row,
html:not(.dark) .sub-row {
  background-color: #e6e6e6 !important;
}

html:not(.dark) .master-row:hover,
html:not(.dark) .sub-row:hover {
  background-color: #dde1e7 !important;
}

/* Master hover target styling when expanded */
.master-hover-target {
  border: 2px solid rgb(59 130 246 / 0.5);
  border-bottom: none;
  border-radius: 0.5rem 0.5rem 0 0;
}

html.dark .master-hover-target {
  border-color: rgb(96 165 250 / 0.5);
}

/* Subcategory hover target styling when master is expanded */
.sub-hover-target {
  box-shadow: 
    inset 2px 0 0 0 rgb(59 130 246 / 0.5),
    inset -2px 0 0 0 rgb(59 130 246 / 0.5);
}

html.dark .sub-hover-target {
  box-shadow: 
    inset 2px 0 0 0 rgb(96 165 250 / 0.5),
    inset -2px 0 0 0 rgb(96 165 250 / 0.5);
}

.sub-hover-target.last-sub {
  box-shadow: 
    inset 2px 0 0 0 rgb(59 130 246 / 0.5),
    inset -2px 0 0 0 rgb(59 130 246 / 0.5),
    inset 0 -2px 0 0 rgb(59 130 246 / 0.5);
  border-bottom-left-radius: 0.5rem;
  border-bottom-right-radius: 0.5rem;
}

html.dark .sub-hover-target.last-sub {
  box-shadow: 
    inset 2px 0 0 0 rgb(96 165 250 / 0.5),
    inset -2px 0 0 0 rgb(96 165 250 / 0.5),
    inset 0 -2px 0 0 rgb(96 165 250 / 0.5);
}

@keyframes spin-slow {
  from {
    transform: rotate(0deg);
  }
  to {
    transform: rotate(360deg);
  }
}

.animate-spin-slow {
  animation: spin-slow 8s linear infinite;
}

/* Hover effect for suggest categories button */
.suggest-categories-btn:not(:disabled):hover svg {
  color: rgb(234 179 8) !important; /* yellow-500 */
}

.dark .suggest-categories-btn:not(:disabled):hover svg {
  color: rgb(250 204 21) !important; /* yellow-400 */
}
</style>
