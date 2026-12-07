<template>
  <!-- Desktop Layout (table row) -->
  <tr ref="rowRef" :class="rowClasses" class="min-[801px]:table-row max-[800px]:hidden">
    <!-- Star -->
    <td class="px-2 max-[1330px]:px-1 py-1.5 w-8 text-center">
      <button @click.stop="toggleStar" class="text-yellow-500 transition-colors star-button translate-y-[2px]">
        <svg class="w-4 h-4 max-[1330px]:w-3.5 max-[1330px]:h-3.5" :fill="transaction.is_starred ? 'currentColor' : 'none'" stroke="currentColor" stroke-width="1.75" viewBox="0 0 24 24">
          <path d="M12 2l2.91 5.88L21 9.27l-4.5 4.38 1.09 6.35L12 17.5l-5.59 2.5L7.5 13.65 3 9.27l6.09-1.39L12 2z" stroke-linejoin="round" stroke-linecap="round" />
        </svg>
      </button>
    </td>

    <!-- Date -->
    <td class="pl-2 max-[1330px]:pl-1 pr-2 max-[1330px]:pr-1 py-1.5 w-24 max-[1330px]:w-20 whitespace-nowrap">
      <span v-if="!isEditing">{{ formatDate(transaction.date) }}</span>
      <div v-else class="relative flex items-center">
        <input 
          type="text" 
          ref="dateTextInput"
          :value="formatDate(editModel.date)" 
          @input="handleDateInput($event)"
          @blur="handleDateBlur"
          placeholder="DD.MM.YYYY"
          class="border-none rounded px-2 max-[1330px]:px-1 pr-7 max-[1330px]:pr-6 py-1 text-[0.83rem] max-[1330px]:text-[0.75rem] w-full dark:bg-zinc-700 dark:border-zinc-600 dark:text-gray-200" 
        />
        <button
          type="button"
          @click.stop="showDatePicker = !showDatePicker"
          class="absolute right-2 p-0.5 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
        >
          <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
          </svg>
        </button>
        <DatePicker
          v-if="showDatePicker"
          :model-value="editModel.date"
          @update:model-value="handleDatePickerSelect"
          :trigger-mode="true"
          @close="showDatePicker = false"
        />
      </div>
    </td>

    <!-- From Account -->
    <td class="pl-2 max-[1330px]:pl-1 pr-2 max-[1330px]:pr-1 py-1.5 w-48 max-[1330px]:w-36 max-w-48 max-[1330px]:max-w-36">
      <span v-if="!isEditing" :title="fromAccountName" class="block truncate" :class="isFromDeleted ? 'text-gray-400 dark:text-gray-500' : ''">{{ fromAccountName }}</span>
      <div v-else class="flex flex-col">
        <SearchableDropdown
          v-model="editModel.from_account_id"
          :options="accountOptions"
          placeholder="Account"
          :error-class="validationErrors.fromAccount ? 'error-border' : ''"
        />
        <div v-if="validationErrors.fromAccount" class="error-text">Account is required</div>
      </div>
    </td>

    <!-- Category -->
    <td class="pl-2 max-[1330px]:pl-1 pr-2 max-[1330px]:pr-1 py-1.5 w-40 max-[1330px]:w-32 max-w-40 max-[1330px]:max-w-32">
      <span v-if="!isEditing" :title="categoryLabel" class="block truncate">{{ categoryLabel }}</span>
      <div v-else class="relative" ref="categoryRef">
        <div class="flex flex-col">
          <input
            v-model="selector.search"
            @focus="selector.open = true"
            @input="selector.open = true"
            @keydown="handleCategoryKeydown"
            :placeholder="selectorLabel || 'Select: Inflow, Transfer, or Category'"
            :class="[
              'border-none rounded px-2 max-[1330px]:px-1 py-1 text-[0.83rem] max-[1330px]:text-[0.75rem] w-full',
              'dark:bg-zinc-700 dark:border-zinc-600 dark:text-gray-200',
              validationErrors.category ? 'error-border' : ''
            ]"
          />
        <div v-if="selector.open" class="absolute z-20 mt-8 bg-[#F9F9F9] dark:bg-[#111111] border border-black/10 dark:border-white/10 rounded-lg shadow-lg w-full max-h-60 overflow-auto">
          <!-- All options from allCategoryOptions, with appropriate filtering -->
          <template v-for="(option, index) in allCategoryOptions" :key="`${option.type}-${option.value}`">
            <!-- Type options (Inflow, Transfer, Outflow) -->
            <div
              v-if="option.type === 'type'"
              @mousedown="option.value === 'inflow' ? selectInflow() : option.value === 'transfer' ? selectTransfer() : null"
              @mouseenter="categoryHighlightedIndex = index"
              :class="[
                'block w-full text-left px-3 py-2 cursor-pointer text-sm font-montserrat border-b border-black/5 dark:border-white/5 last:border-b-0 transition-colors',
                index === categoryHighlightedIndex 
                  ? 'bg-blue-100 dark:bg-blue-900/40 text-blue-800 dark:text-blue-200' 
                  : 'hover:bg-[#F0F0F0] dark:hover:bg-[#1A1A1A] text-black dark:text-white'
              ]"
            >
              {{ option.label }}
            </div>
          </template>
          
          <!-- Outflow Categories Section (only show separator and categories if there are actual categories) -->
          <template v-if="allCategoryOptions.some(opt => opt.type === 'category')">
            <div class="px-3 py-1.5 text-xs text-gray-500 dark:text-gray-400 border-t border-black/10 dark:border-white/10 bg-transparent">Outflow</div>
            <template v-for="(option, index) in allCategoryOptions" :key="`category-${option.type}-${option.value}`">
              <div
                v-if="option.type === 'category' && 'category' in option"
                @mousedown="selectCategory(option.category)"
                @mouseenter="categoryHighlightedIndex = index"
                :class="[
                  'block w-full text-left px-3 py-2 cursor-pointer text-sm font-montserrat border-b border-black/5 dark:border-white/5 last:border-b-0 transition-colors',
                  index === categoryHighlightedIndex 
                    ? 'bg-blue-100 dark:bg-blue-900/40 text-blue-800 dark:text-blue-200' 
                    : 'hover:bg-[#F0F0F0] dark:hover:bg-[#1A1A1A] text-black dark:text-white'
                ]"
              >
                {{ option.label }}
              </div>
            </template>
          </template>
          
          <!-- No categories message (only when there should be categories but none exist) -->
          <div v-if="!allCategoryOptions.some(opt => opt.type === 'category') && allCategoryOptions.some(opt => opt.type === 'type' && opt.value !== 'outflow')" class="px-3 py-2 text-xs text-gray-400 dark:text-gray-500">No categories</div>
        </div>
        <div v-if="validationErrors.category" class="error-text">Category is required</div>
        </div>
      </div>
    </td>

    <!-- Tag -->
    <td class="pl-2 max-[1330px]:pl-1 pr-2 max-[1330px]:pr-1 py-1.5 w-48 max-[1330px]:w-36 max-w-48 max-[1330px]:max-w-36">
      <span v-if="!isEditing" :title="toLabel" class="block truncate" :class="isToDeleted ? 'text-gray-400 dark:text-gray-500' : ''">{{ toLabel }}</span>
      <div v-else class="flex flex-col">
        <div class="flex gap-2">
          <SearchableDropdown
            v-if="isCurrentlyTransfer || isInvestment"
            v-model="editModel.to_account_id"
            :options="toAccountOptions"
            placeholder="To account"
            :error-class="validationErrors.toAccount ? 'error-border' : ''"
          />
          <TagInput 
            v-else-if="isCurrentlyInflow || isCurrentlyOutflow" 
            v-model="editModel.payee" 
            :transaction-type="isCurrentlyInflow ? 'inflow' : 'outflow'"
            :category-id="isCurrentlyOutflow ? (editModel.selectedCategory?.id || props.transaction.budget_category?.id) : undefined"
            :placeholder="isCurrentlyInflow ? 'Income source...' : 'Tag...'" 
          />
          <input
            v-else
            v-model="editModel.payee"
            placeholder="Tag"
            class="border-none rounded px-2 max-[1330px]:px-1 py-1 text-[0.83rem] max-[1330px]:text-[0.75rem] w-full dark:bg-zinc-700 dark:border-zinc-600 dark:text-gray-200"
          />
        </div>
        <div v-if="validationErrors.toAccount && !validationErrors.sameAccount" class="error-text">To account is required</div>
        <div v-if="validationErrors.sameAccount" class="error-text">Cannot transfer to the same account</div>
        <div v-if="validationErrors.multipleTags" class="error-text">Outflow transactions can only have one tag</div>
      </div>
    </td>

    <!-- Outflow -->
    <td class="pl-2 max-[1330px]:pl-1 pr-1 max-[1330px]:pr-0.5 py-1.5 w-28 max-[1330px]:w-24 text-right">
      <template v-if="!isEditing">
        <span v-if="outflowDisplayData.hasNative" class="flex items-end justify-end gap-1 leading-none">
          <span class="transaction-native-units">{{ outflowDisplayData.nativeUnits }}</span>
          <span class="leading-none text-[0.83rem] font-montserrat font-semibold">({{ outflowDisplayData.fiatValue }})</span>
        </span>
        <span v-else>{{ outflowDisplay }}</span>
      </template>
      <div v-else class="flex flex-col ml-auto">
        <div class="relative flex items-center">
          <span v-if="outHint" class="absolute left-2 text-xs text-gray-500 pointer-events-none">{{ outHint }}</span>
          <input
            type="number"
            :step="outStep"
            v-model.number="editModel.outflow"
            :class="[
              'border-none rounded py-1 text-[0.83rem] max-[1330px]:text-[0.75rem] text-right w-full no-spinner',
              'dark:bg-zinc-700 dark:border-zinc-600 dark:text-gray-200',
              validationErrors.outflow ? 'error-border' : '',
              outHint ? 'pl-12 max-[1330px]:pl-10 pr-2 max-[1330px]:pr-1' : 'px-2 max-[1330px]:px-1'
            ]"
            placeholder="0.00"
            @keydown.enter="handleAmountEnter"
          />
        </div>
        <div v-if="validationErrors.outflow" class="error-text text-right">Amount required</div>
      </div>
    </td>

    <!-- Inflow -->
    <td class="pl-2 max-[1330px]:pl-1 pr-1 max-[1330px]:pr-0.5 py-1.5 w-28 max-[1330px]:w-24 text-right">
      <template v-if="!isEditing">
        <span v-if="inflowDisplayData.hasNative" class="flex items-end justify-end gap-1 leading-none">
          <span class="transaction-native-units">{{ inflowDisplayData.nativeUnits }}</span>
          <span class="leading-none text-[0.83rem] font-montserrat font-semibold">({{ inflowDisplayData.fiatValue }})</span>
        </span>
        <span v-else>{{ inflowDisplay }}</span>
      </template>
      <div v-else class="flex flex-col ml-auto">
        <div class="relative flex items-center">
          <span v-if="inHint" class="absolute left-2 text-xs text-gray-500 pointer-events-none">{{ inHint }}</span>
          <input
            type="number"
            :step="inStep"
            v-model.number="editModel.inflow"
            :class="[
              'border-none rounded py-1 text-[0.83rem] max-[1330px]:text-[0.75rem] text-right w-full no-spinner',
              'dark:bg-zinc-700 dark:border-zinc-600 dark:text-gray-200',
              validationErrors.inflow ? 'error-border' : '',
              inHint ? 'pl-12 max-[1330px]:pl-10 pr-2 max-[1330px]:pr-1' : 'px-2 max-[1330px]:px-1'
            ]"
            placeholder="0.00"
            @keydown.enter="handleAmountEnter"
          />
        </div>
        <div v-if="validationErrors.inflow" class="error-text text-right">Amount required</div>
      </div>
    </td>

    <!-- Actions Menu -->
    <td class="px-2 max-[1330px]:px-1 py-2 w-28 max-[1330px]:w-20 text-right relative" @click.stop>
      <div v-if="!isEditing" class="flex justify-center">
        <div class="relative">
          <button 
            @click.stop="$emit('toggleMenu', transaction.id)"
            class="p-1 rounded-full hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors"
            :class="{ 'bg-gray-200 dark:bg-gray-700': menuActive }"
          >
            <svg class="w-4 h-4 max-[1330px]:w-3.5 max-[1330px]:h-3.5 text-gray-600 dark:text-gray-400" fill="currentColor" viewBox="0 0 20 20">
              <path d="M10 6a2 2 0 110-4 2 2 0 010 4zM10 12a2 2 0 110-4 2 2 0 010 4zM10 18a2 2 0 110-4 2 2 0 010 4z"/>
            </svg>
          </button>

          <!-- Actions Menu -->
          <div v-if="menuActive"
               class="absolute right-0 mt-2 w-40 bg-white dark:bg-gray-800 rounded-lg shadow-lg border border-gray-200 dark:border-gray-700"
               style="z-index: 9999 !important;"
               @click.stop>
            <div class="py-1">
              <template v-if="!isStartingBalance">
                <button
                  @click="startEdit(); $emit('closeMenu')"
                  class="block w-full text-left px-4 py-2 text-xs font-montserrat text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700"
                >
                  Edit
                </button>
                <hr class="my-1 border-gray-200 dark:border-gray-700">
              </template>
              <button
                @click="deleteTransaction(); $emit('closeMenu')"
                class="block w-full text-left px-4 py-2 text-xs font-montserrat text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      </div>
      <div v-else class="flex justify-end gap-2">
        <button class="text-xs text-blue-600 dark:text-blue-400 hover:text-blue-800" @click="save">Save</button>
        <button class="text-xs text-gray-500 dark:text-gray-400" @click.stop="cancel">Cancel</button>
      </div>
    </td>
  </tr>

  <!-- Mobile Layout (2-row structure) -->
  <tr :class="rowClasses" class="min-[801px]:hidden">
    <td colspan="8" class="p-0">
      <div class="grid grid-cols-[1fr_1fr_1fr_auto] gap-2 max-[560px]:gap-1.5 p-2 max-[560px]:p-1.5 relative">
        <!-- Row 1: Star+Date | Category | Outflow/Inflow (centered if only one) -->
        <div class="flex items-center gap-1.5 max-[560px]:gap-1">
          <!-- Star -->
          <button @click.stop="toggleStar" class="text-yellow-500 transition-colors star-button flex-shrink-0">
            <svg class="w-3.5 h-3.5 max-[560px]:w-3 max-[560px]:h-3" :fill="transaction.is_starred ? 'currentColor' : 'none'" stroke="currentColor" stroke-width="1.75" viewBox="0 0 24 24">
              <path d="M12 2l2.91 5.88L21 9.27l-4.5 4.38 1.09 6.35L12 17.5l-5.59 2.5L7.5 13.65 3 9.27l6.09-1.39L12 2z" stroke-linejoin="round" stroke-linecap="round" />
            </svg>
          </button>
          <!-- Date -->
          <span v-if="!isEditing" class="text-[0.75rem] max-[560px]:text-[0.65rem] font-montserrat font-medium text-gray-700 dark:text-gray-300 whitespace-nowrap">{{ formatDate(transaction.date) }}</span>
          <div v-else class="relative flex items-center w-full">
            <input 
              type="text" 
              ref="dateTextInput"
              :value="formatDate(editModel.date)" 
              @input="handleDateInput($event)"
              @blur="handleDateBlur"
              placeholder="DD.MM.YYYY"
              class="border-none rounded px-1 pr-6 py-1 text-[0.75rem] max-[560px]:text-[0.65rem] w-full dark:bg-zinc-700 dark:border-zinc-600 dark:text-gray-200" 
            />
            <button
              type="button"
              @click.stop="showDatePicker = !showDatePicker"
              class="absolute right-1 max-[560px]:right-0.5 p-0.5 max-[560px]:p-0 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
            >
              <svg class="w-3 h-3 max-[560px]:w-2.5 max-[560px]:h-2.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
              </svg>
            </button>
            <!-- DatePicker intentionally omitted here; the desktop layout's DatePicker
                 teleports to <body> and serves both layouts via the shared showDatePicker ref -->
          </div>
        </div>

        <!-- Category (Row 1, Col 2) -->
        <div class="flex items-center min-w-0">
          <span v-if="!isEditing" :title="categoryLabel" class="text-[0.75rem] max-[560px]:text-[0.65rem] font-montserrat font-medium text-gray-700 dark:text-gray-300 truncate">{{ categoryLabel }}</span>
          <div v-else class="relative w-full" ref="categoryRef">
            <input
              v-model="selector.search"
              @focus="selector.open = true"
              @input="selector.open = true"
              @keydown="handleCategoryKeydown"
              :placeholder="selectorLabel || 'Select: Inflow, Transfer, or Category'"
              :class="[
                'border-none rounded px-1 py-1 text-[0.75rem] max-[560px]:text-[0.65rem] w-full',
                'dark:bg-zinc-700 dark:border-zinc-600 dark:text-gray-200',
                validationErrors.category ? 'error-border' : ''
              ]"
            />
            <div v-if="selector.open" class="absolute z-20 mt-1 bg-[#F9F9F9] dark:bg-[#111111] border border-black/10 dark:border-white/10 rounded-lg shadow-lg w-full max-h-60 overflow-auto">
              <template v-for="(option, index) in allCategoryOptions" :key="`${option.type}-${option.value}`">
                <div
                  v-if="option.type === 'type'"
                  @mousedown="option.value === 'inflow' ? selectInflow() : option.value === 'transfer' ? selectTransfer() : null"
                  @mouseenter="categoryHighlightedIndex = index"
                  :class="[
                    'block w-full text-left px-3 py-2 cursor-pointer text-sm font-montserrat border-b border-black/5 dark:border-white/5 last:border-b-0 transition-colors',
                    index === categoryHighlightedIndex 
                      ? 'bg-blue-100 dark:bg-blue-900/40 text-blue-800 dark:text-blue-200' 
                      : 'hover:bg-[#F0F0F0] dark:hover:bg-[#1A1A1A] text-black dark:text-white'
                  ]"
                >
                  {{ option.label }}
                </div>
              </template>
              <template v-if="allCategoryOptions.some(opt => opt.type === 'category')">
                <div class="px-3 py-1.5 text-xs text-gray-500 dark:text-gray-400 border-t border-black/10 dark:border-white/10 bg-transparent">Outflow</div>
                <template v-for="(option, index) in allCategoryOptions" :key="`category-${option.type}-${option.value}`">
                  <div
                    v-if="option.type === 'category' && 'category' in option"
                    @mousedown="selectCategory(option.category)"
                    @mouseenter="categoryHighlightedIndex = index"
                    :class="[
                      'block w-full text-left px-3 py-2 cursor-pointer text-sm font-montserrat border-b border-black/5 dark:border-white/5 last:border-b-0 transition-colors',
                      index === categoryHighlightedIndex 
                        ? 'bg-blue-100 dark:bg-blue-900/40 text-blue-800 dark:text-blue-200' 
                        : 'hover:bg-[#F0F0F0] dark:hover:bg-[#1A1A1A] text-black dark:text-white'
                    ]"
                  >
                    {{ option.label }}
                  </div>
                </template>
              </template>
            </div>
          </div>
        </div>
        
        <!-- Amount Column (Row 1, Col 3) - Outflow OR centered single amount -->
        <div :class="[
          'flex items-center justify-end text-right',
          (hasOnlyOutflow || hasOnlyInflow) && !isEditing ? 'row-span-2' : ''
        ]">
          <template v-if="!isEditing">
            <!-- Show only outflow if it has a value -->
            <template v-if="outflowDisplay !== '—' && (inflowDisplay === '—' || !hasOnlyInflow)">
              <template v-if="outflowDisplayData.hasNative">
                <span v-if="windowWidth >= 400" class="flex items-end justify-end gap-1 leading-none">
                  <span class="transaction-native-units text-[9px] max-[560px]:text-[8px]">-{{ outflowDisplayData.nativeUnits }}</span>
                  <span class="leading-none text-[0.75rem] max-[560px]:text-[0.65rem] font-montserrat font-semibold">({{ outflowDisplayData.fiatValue }})</span>
                </span>
                <span v-else class="text-[0.75rem] max-[560px]:text-[0.65rem] font-montserrat font-semibold text-gray-700 dark:text-gray-300">-{{ outflowDisplayData.fiatValue }}</span>
              </template>
              <span v-else class="text-[0.75rem] max-[560px]:text-[0.65rem] font-montserrat font-semibold text-gray-700 dark:text-gray-300">-{{ outflowDisplay }}</span>
            </template>
            <!-- Show only inflow if it has a value and outflow is empty -->
            <template v-else-if="inflowDisplay !== '—' && outflowDisplay === '—'">
              <template v-if="inflowDisplayData.hasNative">
                <span v-if="windowWidth >= 400" class="flex items-end justify-end gap-1 leading-none">
                  <span class="transaction-native-units text-[9px] max-[560px]:text-[8px]">+{{ inflowDisplayData.nativeUnits }}</span>
                  <span class="leading-none text-[0.75rem] max-[560px]:text-[0.65rem] font-montserrat font-semibold">({{ inflowDisplayData.fiatValue }})</span>
                </span>
                <span v-else class="text-[0.75rem] max-[560px]:text-[0.65rem] font-montserrat font-semibold text-gray-700 dark:text-gray-300">+{{ inflowDisplayData.fiatValue }}</span>
              </template>
              <span v-else class="text-[0.75rem] max-[560px]:text-[0.65rem] font-montserrat font-semibold text-gray-700 dark:text-gray-300">+{{ inflowDisplay }}</span>
            </template>
          </template>
          <div v-else class="flex flex-col ml-auto w-full">
            <input
              type="number"
              :step="outStep"
              v-model.number="editModel.outflow"
              :class="[
                'border-none rounded py-1 text-[0.75rem] max-[560px]:text-[0.65rem] text-right w-full no-spinner',
                'dark:bg-zinc-700 dark:border-zinc-600 dark:text-gray-200',
                validationErrors.outflow ? 'error-border' : 'px-1'
              ]"
              placeholder="0.00"
            />
          </div>
        </div>
        
        <!-- Actions Menu (Col 4, spans both rows) -->
        <div class="row-span-2 flex items-center justify-center">
          <div v-if="!isEditing" class="relative">
            <button 
              @click.stop="$emit('toggleMenu', transaction.id)"
              class="p-1 max-[560px]:p-0.5 rounded-full hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors"
              :class="{ 'bg-gray-200 dark:bg-gray-700': menuActive }"
            >
              <svg class="w-3.5 h-3.5 max-[560px]:w-3 max-[560px]:h-3 text-gray-600 dark:text-gray-400" fill="currentColor" viewBox="0 0 20 20">
                <path d="M10 6a2 2 0 110-4 2 2 0 010 4zM10 12a2 2 0 110-4 2 2 0 010 4zM10 18a2 2 0 110-4 2 2 0 010 4z"/>
              </svg>
            </button>
            <div v-if="menuActive"
                 class="absolute right-0 mt-2 w-40 bg-white dark:bg-gray-800 rounded-lg shadow-lg border border-gray-200 dark:border-gray-700 z-[60]"
                 @click.stop>
              <div class="py-1">
                <template v-if="!isStartingBalance">
                  <button
                    @click="windowWidth < 800 && openEditTransactionModal ? (openEditTransactionModal(transaction), $emit('closeMenu')) : (startEdit(), $emit('closeMenu'))"
                    class="block w-full text-left px-4 py-2 text-xs font-montserrat text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700"
                  >
                    Edit
                  </button>
                  <hr class="my-1 border-gray-200 dark:border-gray-700">
                </template>
                <button
                  @click="deleteTransaction(); $emit('closeMenu')"
                  class="block w-full text-left px-4 py-2 text-xs font-montserrat text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20"
                >
                  Delete
                </button>
              </div>
            </div>
          </div>
          <div v-else class="flex flex-col gap-1">
            <button class="text-xs max-[560px]:text-[10px] text-blue-600 dark:text-blue-400 hover:text-blue-800" @click="save">Save</button>
            <button class="text-xs max-[560px]:text-[10px] text-gray-500 dark:text-gray-400" @click.stop="cancel">Cancel</button>
          </div>
        </div>
        
        <!-- Row 2: Account | Tag | Inflow -->
        <!-- Account (Row 2, Col 1) -->
        <div class="flex items-center min-w-0">
          <span v-if="!isEditing" :title="fromAccountName" :class="['text-[0.75rem] max-[560px]:text-[0.65rem] font-montserrat font-medium truncate max-[640px]:max-w-[80px]', isFromDeleted ? 'text-gray-400 dark:text-gray-500' : 'text-gray-700 dark:text-gray-300']">{{ truncatedAccountName }}</span>
          <div v-else class="flex flex-col w-full">
            <SearchableDropdown
              v-model="editModel.from_account_id"
              :options="accountOptions"
              placeholder="Account"
              :error-class="validationErrors.fromAccount ? 'error-border' : ''"
            />
          </div>
        </div>
        
        <!-- Tag (Row 2, Col 2) -->
        <div class="flex items-center min-w-0">
          <span v-if="!isEditing" :title="toLabel" :class="['text-[0.75rem] max-[560px]:text-[0.65rem] font-montserrat font-medium truncate', isToDeleted ? 'text-gray-400 dark:text-gray-500' : 'text-gray-700 dark:text-gray-300']">{{ toLabel }}</span>
          <div v-else class="flex flex-col w-full">
            <div class="flex gap-2">
              <SearchableDropdown
                v-if="isCurrentlyTransfer || isInvestment"
                v-model="editModel.to_account_id"
                :options="toAccountOptions"
                placeholder="To account"
                :error-class="validationErrors.toAccount ? 'error-border' : ''"
              />
              <TagInput 
                v-else-if="isCurrentlyInflow || isCurrentlyOutflow" 
                v-model="editModel.payee" 
                :transaction-type="isCurrentlyInflow ? 'inflow' : 'outflow'"
                :category-id="isCurrentlyOutflow ? (editModel.selectedCategory?.id || props.transaction.budget_category?.id) : undefined"
                :placeholder="isCurrentlyInflow ? 'Income source...' : 'Tag...'" 
              />
              <input
                v-else
                v-model="editModel.payee"
                placeholder="Tag"
                class="border-none rounded px-1 py-1 text-[0.75rem] max-[560px]:text-[0.65rem] w-full dark:bg-zinc-700 dark:border-zinc-600 dark:text-gray-200"
              />
            </div>
          </div>
        </div>
        
        <!-- Inflow (Row 2, Col 3) - only show if both amounts exist or in edit mode -->
        <div v-if="isEditing || (outflowDisplay !== '—' && inflowDisplay !== '—')" class="flex items-center justify-end text-right">
          <template v-if="!isEditing">
            <template v-if="inflowDisplay !== '—'">
              <template v-if="inflowDisplayData.hasNative">
                <span v-if="windowWidth >= 400" class="flex items-end justify-end gap-1 leading-none">
                  <span class="transaction-native-units text-[9px] max-[560px]:text-[8px]">+{{ inflowDisplayData.nativeUnits }}</span>
                  <span class="leading-none text-[0.75rem] max-[560px]:text-[0.65rem] font-montserrat font-semibold">({{ inflowDisplayData.fiatValue }})</span>
                </span>
                <span v-else class="text-[0.75rem] max-[560px]:text-[0.65rem] font-montserrat font-semibold text-gray-700 dark:text-gray-300">+{{ inflowDisplayData.fiatValue }}</span>
              </template>
              <span v-else class="text-[0.75rem] max-[560px]:text-[0.65rem] font-montserrat font-semibold text-gray-700 dark:text-gray-300">+{{ inflowDisplay }}</span>
            </template>
          </template>
          <div v-else class="flex flex-col ml-auto w-full">
            <input
              type="number"
              :step="inStep"
              v-model.number="editModel.inflow"
              :class="[
                'border-none rounded py-1 text-[0.75rem] max-[560px]:text-[0.65rem] text-right w-full no-spinner',
                'dark:bg-zinc-700 dark:border-zinc-600 dark:text-gray-200',
                validationErrors.inflow ? 'error-border' : 'px-1'
              ]"
              placeholder="0.00"
            />
          </div>
        </div>
      </div>
    </td>
  </tr>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch, onMounted, onUnmounted, inject } from 'vue'
import { storeToRefs } from 'pinia'
import { useAccountsStore } from '@/stores/accounts'
import { useTransactions } from '@/composables/useTransactions'
import { useBudgetCategories } from '@/composables/useBudgetCategories'
import type { BudgetCategory } from '@/composables/useBudgetCategories'
import TagInput from '@/components/TagInput.vue'
import SearchableDropdown from '@/components/SearchableDropdown.vue'
import DatePicker from '@/components/DatePicker.vue'
import { parseDDMMYYYY } from '@/utils/dates'
import type { Transaction } from '@/types'
import { useConfirm } from '@/composables/useConfirm'
import { useToastStore } from '@/stores/toast'

// Type for category dropdown options (discriminated union)
type CategoryOption =
  | { type: 'type'; value: string; label: string }
  | { type: 'category'; value: string; label: string; category: BudgetCategory }

const props = defineProps<{ transaction: Transaction; editingId?: string | null; index?: number; menuActive?: boolean }>()
const emit = defineEmits<{ (e: 'edit', id: string): void; (e: 'toggleMenu', id: string): void; (e: 'closeMenu'): void; (e: 'refresh'): void; (e: 'openEditModal', transaction: Transaction): void }>()

const { formatCurrency, remove } = useTransactions()
const { categories, fetchCategories } = useBudgetCategories()
const aStore = useAccountsStore()
const { accounts } = storeToRefs(aStore)
const { confirm } = useConfirm()
const toast = useToastStore()

// Inject function to open edit transaction modal
const openEditTransactionModal = inject<(transaction: Transaction) => void>('openEditTransactionModal')

const isEditing = computed(() => props.editingId === props.transaction.id)

// Row styling based on index for alternating colors
const rowClasses = computed(() => {
  const classes: string[] = ['transaction-row']
  
  // Alternating background based on index (even = colored, odd = transparent)
  if (props.index !== undefined) {
    if (props.index % 2 === 0) {
      classes.push('transaction-row-even')
    } else {
      classes.push('transaction-row-odd')
    }
  } else {
    // Fallback if no index provided
    classes.push('transaction-row-even')
  }
  
  // Menu active state - increase z-index when menu is open
  if (props.menuActive) {
    classes.push('menu-active')
  }
  
  // Editing state
  if (isEditing.value) {
    classes.push('editing-active', 'bg-yellow-50', 'dark:bg-yellow-900/20')
  }
  
  return classes
})

// Starting balance transactions can only be deleted, not edited
const isStartingBalance = computed(() => String(props.transaction.payee || '').toLowerCase() === 'starting balance')

// Original transaction type
const isTransfer = computed(() => props.transaction.transaction_type === 'transfer')
const isInvestment = computed(() => props.transaction.transaction_type === 'investment')
const isInflow = computed(() => props.transaction.transaction_type === 'inflow')
const isOutflow = computed(() => props.transaction.transaction_type === 'outflow')

// Current edit state transaction type (considers user selections)
const currentEditType = computed(() => {
  if (editModel.categoryText === 'Transfer') return 'transfer'
  if (editModel.categoryText === 'Inflow') return 'inflow'
  if (editModel.selectedCategory?.id) return 'outflow'
  // For existing transactions, check the original transaction type
  if (props.transaction.transaction_type === 'outflow') {
    return 'outflow'
  }
  // Fallback to original type
  return props.transaction.transaction_type
})

const isCurrentlyTransfer = computed(() => currentEditType.value === 'transfer')
const isCurrentlyInflow = computed(() => currentEditType.value === 'inflow')
const isCurrentlyOutflow = computed(() => currentEditType.value === 'outflow')

// Category selector state (similar to TransactionFormRow)
const selector = reactive({
  search: '',
  open: false
})
const categoryHighlightedIndex = ref(0)

// Category selector logic
const selectorLabel = computed(() => {
  if (isInflow.value) return 'Inflow'
  if (isTransfer.value) return 'Transfer'
  if (isOutflow.value && editModel.selectedCategory) {
    return editModel.selectedCategory.name || 'Loading...'
  }
  return 'Select: Inflow, Transfer, or Category'
})

// All category options for keyboard navigation (types + categories)
const allCategoryOptions = computed<CategoryOption[]>(() => {
  const options: CategoryOption[] = []
  const q = selector.search.trim().toLowerCase()
  
  // Include type options if they match the search or search is empty
  if (!q || 'inflow'.includes(q)) {
    options.push({ type: 'type', value: 'inflow', label: 'Inflow' })
  }
  if (!q || 'transfer'.includes(q)) {
    options.push({ type: 'type', value: 'transfer', label: 'Transfer' })
  }
  
  // Add categories - use all categories for search, not filteredCategories, but exclude Investments (internal)
  const baseCategories = categories.value.filter(c => c.name?.toLowerCase() !== 'investments')
  const categoriesToShow = !q ? baseCategories : baseCategories.filter(c => c.name?.toLowerCase()?.includes(q))
  categoriesToShow
    .slice()
    .sort((a, b) => (a.name || '').localeCompare(b.name || ''))
    .forEach(category => {
    if (category.name) {
      options.push({ type: 'category', value: category.id, label: category.name, category })
    }
    })
  
  return options
})

// Handle keyboard navigation in category field
const handleCategoryKeydown = (event: KeyboardEvent) => {
  if (!selector.open) {
    if (event.key === 'ArrowDown' || event.key === 'Enter') {
      selector.open = true
      categoryHighlightedIndex.value = 0
      event.preventDefault()
      return
    }
    return
  }

  switch (event.key) {
    case 'ArrowDown':
      event.preventDefault()
      categoryHighlightedIndex.value = (categoryHighlightedIndex.value + 1) % allCategoryOptions.value.length
      break
      
    case 'ArrowUp':
      event.preventDefault()
      categoryHighlightedIndex.value = categoryHighlightedIndex.value === 0 
        ? allCategoryOptions.value.length - 1 
        : categoryHighlightedIndex.value - 1
      break
      
    case 'Enter':
      event.preventDefault()
      const selectedOption = allCategoryOptions.value[categoryHighlightedIndex.value]
      if (selectedOption) {
        if (selectedOption.type === 'type') {
          if (selectedOption.value === 'inflow') selectInflow()
          else if (selectedOption.value === 'transfer') selectTransfer()
        } else if (selectedOption.category) {
          selectCategory(selectedOption.category)
        }
      }
      break
      
    case 'Escape':
      event.preventDefault()
      selector.open = false
      break
  }
}

// Reset highlighted index when options change
watch(allCategoryOptions, () => {
  categoryHighlightedIndex.value = 0
})

const selectInflow = () => {
  editModel.selectedCategory = null
  editModel.categoryText = 'Inflow'
  selector.search = 'Inflow'
  selector.open = false
  // Clear validation errors when switching to inflow
  validationErrors.category = false
  validationErrors.outflow = false
}

const selectTransfer = () => {
  editModel.selectedCategory = null
  editModel.categoryText = 'Transfer'
  selector.search = 'Transfer'
  selector.open = false
  // Clear validation errors when switching to transfer
  validationErrors.category = false
}

const selectCategory = (category: any) => {
  editModel.selectedCategory = category
  editModel.categoryText = category.name || ''
  selector.search = category.name || ''
  selector.open = false
}

// Track window width for responsive date formatting
const windowWidth = ref(typeof window !== 'undefined' ? window.innerWidth : 1100)

const updateWindowWidth = () => {
  windowWidth.value = window.innerWidth
}

// Format date as DD.MM below 1100px, DD.MM.YYYY above
const formatDate = (d?: string) => {
  if (!d) return '—'
  const dateObj = typeof d === 'string' ? new Date(d + 'T00:00:00') : d
  const dd = String(dateObj.getDate()).padStart(2, '0')
  const mm = String(dateObj.getMonth() + 1).padStart(2, '0')
  
  // Show year only if width > 1100px
  if (windowWidth.value > 1100) {
    const yyyy = dateObj.getFullYear()
    return `${dd}.${mm}.${yyyy}`
  } else {
    return `${dd}.${mm}`
  }
}

// Helper to get category name reactively from the shared categories array
const getCategoryName = computed(() => {
  const categoryId = props.transaction.budget_category_id
  if (!categoryId) return null
  // Look up from reactive categories array for live updates on rename
  const category = categories.value.find(c => c.id === categoryId)
  // Fall back to joined data if category not found (e.g., deleted)
  return category?.name ?? props.transaction.budget_category?.name ?? null
})

const categoryLabel = computed(() => {
  if (isCurrentlyTransfer.value) return 'Transfer'
  if (isCurrentlyInflow.value) return 'Inflow'
  if (isCurrentlyOutflow.value) {
    // Check if this is a balance transaction from an off-budget account
    const isOffBudgetAccount = props.transaction.from_account?.account_type_id === 'off_budget_main_currency' ||
                              isInvestmentType(props.transaction.from_account?.account_type_id)
    const isBalanceTransaction = props.transaction.payee === 'Uncategorized' &&
                                getCategoryName.value === 'Other'

    if (isOffBudgetAccount && isBalanceTransaction) {
      return 'Outflow'
    }

    const categoryName = getCategoryName.value
    // Hide "Outflow:" prefix under 1400px to save space
    if (windowWidth.value < 1400) {
      return categoryName || 'Outflow'
    }
    return categoryName ? `Outflow: ${categoryName}` : 'Outflow'
  }
  return getCategoryName.value || '—'
})

const toLabel = computed(() => {
  if (isCurrentlyTransfer.value) {
    const name = fullToAccount.value?.name || (props.transaction.to_account_id ? 'Deleted Account' : '—')
    return name === '—' ? '—' : `To: ${name}`
  }

  // Check if this is a balance transaction from an off-budget account
  const isOffBudgetAccount = props.transaction.from_account?.account_type_id === 'off_budget_main_currency' ||
                            isInvestmentType(props.transaction.from_account?.account_type_id)
  const isBalanceTransaction = props.transaction.payee === 'Uncategorized' &&
                              getCategoryName.value === 'Other'

  if (isOffBudgetAccount && isBalanceTransaction) {
    return 'Off-budget' // Show "Off-budget" for balance transactions from off-budget accounts
  }

  // Fallback: if no explicit tag/payee but category exists for outflows, use category name as the tag
  if ((props.transaction.payee == null || props.transaction.payee === '') && props.transaction.transaction_type === 'outflow') {
    const categoryName = getCategoryName.value
    if (categoryName && categoryName.trim().length > 0) return categoryName
  }

  return props.transaction.payee || '—'
})

// Full account objects for richer unit/currency formatting
const fullFromAccount = computed(() => accounts.value.find(a => a.id === props.transaction.from_account_id) || null)
const fullToAccount = computed(() => accounts.value.find(a => a.id === props.transaction.to_account_id) || null)

const fromAccountName = computed(() => {
  if (fullFromAccount.value) return fullFromAccount.value.name || 'Loading...'
  if (props.transaction.from_account_id) return 'Deleted Account'
  return '—'
})

const truncatedAccountName = computed(() => {
  const name = fromAccountName.value
  if (windowWidth.value < 640 && name.length > 12) {
    return name.substring(0, 12) + '...'
  } else if (windowWidth.value < 680 && name.length > 15) {
    return name.substring(0, 15) + '...'
  }
  return name
})

const isFromDeleted = computed(() => !fullFromAccount.value && !!props.transaction.from_account_id)
const isToDeleted = computed(() => isCurrentlyTransfer.value && !fullToAccount.value && !!props.transaction.to_account_id)

// Computed properties to determine if only one amount is displayed (for mobile layout)
const hasOnlyOutflow = computed(() => outflowDisplay.value !== '—' && inflowDisplay.value === '—')
const hasOnlyInflow = computed(() => inflowDisplay.value !== '—' && outflowDisplay.value === '—')

const symbolForAccount = (account?: any) => {
  if (!account) return ''
  const type = account.account_type_id
  // Use short symbols in UI
  if (type === 'stocks') return (account.asset_symbol || account.currency_code || '').toUpperCase()
  if (type === 'crypto') return (account.currency_code || account.asset_symbol || '').toUpperCase()
  if (type === 'commodities') {
    const ticker = (account.currency_code || account.asset_symbol || '').toUpperCase()
    return ticker ? `${ticker} g` : ''
  }
  if (type === 'forex') return (account.currency_code || '').toUpperCase()
  return (account.currency_code || '').toUpperCase()
}

const formatNativeUnits = (quantity?: number | null, account?: any) => {
  if (!quantity && quantity !== 0) return '—'
  const symbol = symbolForAccount(account)
  return symbol ? `${quantity} ${symbol}` : `${quantity}`
}

const isCashType = (typeId?: string) => typeId === 'on_budget' || typeId === 'off_budget_main_currency'
const isInvestmentType = (typeId?: string) => !!typeId && ['stocks', 'crypto', 'commodities', 'real_estate', 'forex'].includes(typeId)

const outflowDisplay = computed(() => {
  const t = props.transaction
  
  if (t.transaction_type === 'outflow') {
    // For outflows from investment accounts, show both native units and fiat value
    const fromType = t.from_account?.account_type_id
    if (isInvestmentType(fromType) && t.asset_quantity) {
      const nativeUnits = formatNativeUnits(t.asset_quantity, fullFromAccount.value || undefined)
      const fiatValue = formatCurrency(t.amount) // For outflows, fiat amount is in t.amount
      return `${nativeUnits} (${fiatValue})`
    }
    
    // For regular cash accounts, show outflow amount (t.amount)
    return formatCurrency(t.amount)
  }
  
  if (t.transaction_type === 'inflow') {
    // For inflows, show outflow amount if it exists
    if (t.amount && t.amount > 0) {
      // For investment accounts, show native units with fiat value
      const fromType = t.from_account?.account_type_id
      if (isInvestmentType(fromType) && t.asset_price) {
        // Get secondary native amount from memo field to avoid precision errors
        let nativeUnits = 0
        if (t.memo && t.memo.startsWith('secondary_native:')) {
          nativeUnits = Number(t.memo.replace('secondary_native:', ''))
        } else {
          // Fallback to conversion if memo not available
          nativeUnits = Number((t.amount / t.asset_price).toFixed(8))
        }
        const nativeUnitsFormatted = formatNativeUnits(nativeUnits, fullFromAccount.value || undefined)
        const fiatValue = formatCurrency(t.amount)
        return `${nativeUnitsFormatted} (${fiatValue})`
      }
      
      // For regular cash accounts, show outflow amount
      return formatCurrency(t.amount)
    }
    return '—'
  }
  
  if (t.transaction_type === 'transfer') {
    // Check if this is a transfer from an investment account
    const fromType = t.from_account?.account_type_id
    if (isInvestmentType(fromType) && t.asset_quantity) {
      // Transfer from investment account - show native units with fiat value
      const nativeUnits = formatNativeUnits(t.asset_quantity, fullFromAccount.value || undefined)
      const fiatValue = formatCurrency(t.amount)
      return `${nativeUnits} (${fiatValue})`
    } else {
      // Regular transfer - show fiat amount
      return formatCurrency(t.amount)
    }
  }
  
  if (t.transaction_type === 'investment') {
    const fromType = t.from_account?.account_type_id
    const toType = t.to_account?.account_type_id
    
    // Check if this is actually a transfer (has both from and to accounts)
    if (t.from_account_id && t.to_account_id) {
      if (isInvestmentType(fromType) && t.asset_quantity) {
        // Transfer from investment account - show native units with fiat value
        const nativeUnits = formatNativeUnits(t.asset_quantity, fullFromAccount.value || undefined)
        // Calculate fiat value from native units and original price for accurate display
        const calculatedFiatAmount = t.asset_quantity * (t.asset_price || 0)
        const fiatValue = formatCurrency(calculatedFiatAmount)
        return `${nativeUnits} (${fiatValue})`
      } else {
        // Regular transfer - show fiat amount
        return formatCurrency(t.amount)
      }
    } else {
      // Actual investment transaction (buy/sell)
    if (isCashType(fromType) && isInvestmentType(toType)) {
        return formatCurrency(t.amount)
    }
    if (isInvestmentType(fromType) && isCashType(toType)) {
      return formatNativeUnits(t.asset_quantity, fullFromAccount.value || undefined)
    }
  }
  }
  
  return '—'
})

// Structured display data for styling native units differently
const outflowDisplayData = computed(() => {
  const t = props.transaction
  
  // Check if this transaction has native units to display
  const fromType = t.from_account?.account_type_id
  
  if (t.transaction_type === 'outflow' && isInvestmentType(fromType) && t.asset_quantity) {
    return {
      nativeUnits: formatNativeUnits(t.asset_quantity, fullFromAccount.value || undefined),
      fiatValue: formatCurrency(t.amount),
      hasNative: true
    }
  }
  
  if (t.transaction_type === 'inflow' && t.amount && t.amount > 0 && isInvestmentType(fromType) && t.asset_price) {
    let nativeUnits = 0
    if (t.memo && t.memo.startsWith('secondary_native:')) {
      nativeUnits = Number(t.memo.replace('secondary_native:', ''))
    } else {
      nativeUnits = Number((t.amount / t.asset_price).toFixed(8))
    }
    return {
      nativeUnits: formatNativeUnits(nativeUnits, fullFromAccount.value || undefined),
      fiatValue: formatCurrency(t.amount),
      hasNative: true
    }
  }
  
  if (t.transaction_type === 'transfer' && isInvestmentType(fromType) && t.asset_quantity) {
    return {
      nativeUnits: formatNativeUnits(t.asset_quantity, fullFromAccount.value || undefined),
      fiatValue: formatCurrency(t.amount),
      hasNative: true
    }
  }
  
  if (t.transaction_type === 'investment' && t.from_account_id && t.to_account_id) {
    if (isInvestmentType(fromType) && t.asset_quantity) {
      const calculatedFiatAmount = t.asset_quantity * (t.asset_price || 0)
      return {
        nativeUnits: formatNativeUnits(t.asset_quantity, fullFromAccount.value || undefined),
        fiatValue: formatCurrency(calculatedFiatAmount),
        hasNative: true
      }
    }
  }
  
  return {
    nativeUnits: null,
    fiatValue: outflowDisplay.value,
    hasNative: false
  }
})

const inflowDisplay = computed(() => {
  const t = props.transaction
  
  if (t.transaction_type === 'inflow') {
    // For inflows to investment accounts, show both native units and fiat value
    const fromType = t.from_account?.account_type_id
    if (isInvestmentType(fromType) && t.asset_quantity) {
      const nativeUnits = formatNativeUnits(t.asset_quantity, fullFromAccount.value || undefined)
      // Prefer stored fiat_amount (historical value) over calculation
      // This ensures Starting Balance transactions show their actual recorded value
      const fiatAmount = (t.fiat_amount && t.fiat_amount > 0)
        ? t.fiat_amount
        : t.asset_quantity * (t.asset_price || 0)
      const fiatValue = formatCurrency(fiatAmount)
      return `${nativeUnits} (${fiatValue})`
    }

    // For regular cash accounts, show inflow amount (t.fiat_amount)
    return formatCurrency(t.fiat_amount || 0)
  }
  
  if (t.transaction_type === 'outflow') {
    // For outflows, show inflow amount if it exists
    if (t.fiat_amount && t.fiat_amount > 0) {
      // For investment accounts, show native units with fiat value
      const fromType = t.from_account?.account_type_id
      if (isInvestmentType(fromType) && t.asset_price) {
        // Get secondary native amount from memo field to avoid precision errors
        let nativeUnits = 0
        if (t.memo && t.memo.startsWith('secondary_native:')) {
          nativeUnits = Number(t.memo.replace('secondary_native:', ''))
        } else {
          // Fallback to conversion if memo not available
          nativeUnits = Number((t.fiat_amount / t.asset_price).toFixed(8))
        }
        const nativeUnitsFormatted = formatNativeUnits(nativeUnits, fullFromAccount.value || undefined)
        const fiatValue = formatCurrency(t.fiat_amount)
        return `${nativeUnitsFormatted} (${fiatValue})`
      }
      
      // For regular cash accounts, show inflow amount
      return formatCurrency(t.fiat_amount)
    }
    return '—'
  }
  
  if (t.transaction_type === 'transfer') {
    // Check if this is a transfer from/to an investment account
    const fromType = t.from_account?.account_type_id
    const toType = t.to_account?.account_type_id
    
    if (isInvestmentType(fromType) && t.asset_quantity) {
      // Transfer from investment account - inflow is always fiat amount
      return formatCurrency(t.fiat_amount || 0)
    } else if (isInvestmentType(toType) && t.asset_quantity) {
      // Transfer to investment account - show native units with fiat value
      const nativeUnits = formatNativeUnits(t.asset_quantity, fullToAccount.value || undefined)
      const fiatValue = formatCurrency(t.fiat_amount || 0)
      return `${nativeUnits} (${fiatValue})`
    } else {
      // Regular transfer - inflow shows the amount entering destination account
      return formatCurrency(t.fiat_amount ?? t.amount)
    }
  }
  
  if (t.transaction_type === 'investment') {
    const fromType = t.from_account?.account_type_id
    const toType = t.to_account?.account_type_id
    
    // Check if this is actually a transfer (has both from and to accounts)
    if (t.from_account_id && t.to_account_id) {
      if (isInvestmentType(fromType) && t.asset_quantity) {
        // Transfer from investment account - inflow is always fiat amount
        return formatCurrency(t.fiat_amount || 0)
      } else {
        // Regular transfer - inflow shows the amount entering destination account
        return formatCurrency(t.fiat_amount ?? t.amount)
      }
    } else {
      // Actual investment transaction (buy/sell)
    if (isCashType(fromType) && isInvestmentType(toType)) {
      return formatNativeUnits(t.asset_quantity, fullToAccount.value || undefined)
    }
    if (isInvestmentType(fromType) && isCashType(toType)) {
        return formatCurrency(t.amount)
      }
    }
  }
  
  return '—'
})

// Structured display data for styling native units differently
const inflowDisplayData = computed(() => {
  const t = props.transaction
  
  // Check if this transaction has native units to display
  const fromType = t.from_account?.account_type_id
  const toType = t.to_account?.account_type_id
  
  if (t.transaction_type === 'inflow' && isInvestmentType(fromType) && t.asset_quantity) {
    // Prefer stored fiat_amount (historical value) over calculation
    // This ensures Starting Balance transactions show their actual recorded value
    // even when asset_price is missing/null
    const fiatAmount = (t.fiat_amount && t.fiat_amount > 0)
      ? t.fiat_amount
      : t.asset_quantity * (t.asset_price || 0)
    return {
      nativeUnits: formatNativeUnits(t.asset_quantity, fullFromAccount.value || undefined),
      fiatValue: formatCurrency(fiatAmount),
      hasNative: true
    }
  }
  
  if (t.transaction_type === 'outflow' && t.fiat_amount && t.fiat_amount > 0 && isInvestmentType(fromType) && t.asset_price) {
    let nativeUnits = 0
    if (t.memo && t.memo.startsWith('secondary_native:')) {
      nativeUnits = Number(t.memo.replace('secondary_native:', ''))
    } else {
      nativeUnits = Number((t.fiat_amount / t.asset_price).toFixed(8))
    }
    return {
      nativeUnits: formatNativeUnits(nativeUnits, fullFromAccount.value || undefined),
      fiatValue: formatCurrency(t.fiat_amount),
      hasNative: true
    }
  }
  
  if (t.transaction_type === 'transfer' && isInvestmentType(toType) && t.asset_quantity) {
    return {
      nativeUnits: formatNativeUnits(t.asset_quantity, fullToAccount.value || undefined),
      fiatValue: formatCurrency(t.fiat_amount || 0),
      hasNative: true
    }
  }
  
  if (t.transaction_type === 'investment' && isCashType(fromType) && isInvestmentType(toType) && t.asset_quantity) {
    return {
      nativeUnits: formatNativeUnits(t.asset_quantity, fullToAccount.value || undefined),
      fiatValue: null,
      hasNative: true
    }
  }
  
  return {
    nativeUnits: null,
    fiatValue: inflowDisplay.value,
    hasNative: false
  }
})

// Helper function to determine the correct amounts for editing
const getEditAmounts = (transaction: Transaction) => {
  const t = transaction
  let outflow: number | undefined = undefined
  let inflow: number | undefined = undefined
  
  // Helper to format fiat amounts to 2 decimal places
  const formatFiatAmount = (amount: number | undefined) => {
    return amount ? Number(amount.toFixed(2)) : undefined
  }
  
  if (t.transaction_type === 'outflow') {
    // For outflows from investment accounts, show native units
    const fromType = t.from_account?.account_type_id
    if (isInvestmentType(fromType) && t.asset_quantity) {
      outflow = t.asset_quantity
    } else {
      outflow = formatFiatAmount(t.amount) // Outflow amount (always in 'amount' field)
    }
    
    // Check for secondary inflow amount
    if (t.fiat_amount && t.fiat_amount > 0) {
      if (isInvestmentType(fromType) && t.asset_price) {
        // Get secondary native amount from memo field to avoid precision errors
        if (t.memo && t.memo.startsWith('secondary_native:')) {
          inflow = Number(t.memo.replace('secondary_native:', ''))
        } else {
          // Fallback to conversion if memo not available
          inflow = Number((t.fiat_amount / t.asset_price).toFixed(8))
        }
      } else {
        inflow = formatFiatAmount(t.fiat_amount)
      }
    }
  } else if (t.transaction_type === 'inflow') {
    // For inflows to investment accounts, show native units
    const fromType = t.from_account?.account_type_id
    if (isInvestmentType(fromType) && t.asset_quantity) {
      inflow = t.asset_quantity
    } else {
      inflow = formatFiatAmount(t.fiat_amount) // Inflow amount (always in 'fiat_amount' field)
    }
    
    // Check for secondary outflow amount
    if (t.amount && t.amount > 0) {
      if (isInvestmentType(fromType) && t.asset_price) {
        // Get secondary native amount from memo field to avoid precision errors
        if (t.memo && t.memo.startsWith('secondary_native:')) {
          outflow = Number(t.memo.replace('secondary_native:', ''))
        } else {
          // Fallback to conversion if memo not available
          outflow = Number((t.amount / t.asset_price).toFixed(8))
        }
      } else {
        outflow = formatFiatAmount(t.amount)
      }
    }
  } else if (t.transaction_type === 'transfer') {
    // Check if this is a transfer from/to an investment account
    const fromType = t.from_account?.account_type_id
    const toType = t.to_account?.account_type_id
    
    if (isInvestmentType(fromType) && t.asset_quantity) {
      // Transfer from investment account - show native units for outflow
      outflow = t.asset_quantity // Native units for outflow
      inflow = formatFiatAmount(t.fiat_amount) // Fiat amount for inflow (no fallback to amount)
    } else if (isInvestmentType(toType) && t.asset_quantity) {
      // Transfer to investment account - show fiat for outflow, native for inflow
      outflow = formatFiatAmount(t.amount) // Fiat amount for outflow
      inflow = t.asset_quantity // Native units for inflow
    } else {
      // Regular transfer between cash accounts
      outflow = formatFiatAmount(t.amount) // Amount leaving source account
      inflow = formatFiatAmount(t.fiat_amount ?? t.amount) // Amount entering destination account (may differ for fees)
    }
  } else if (t.transaction_type === 'investment') {
    const fromType = t.from_account?.account_type_id
    const toType = t.to_account?.account_type_id
    
    // Check if this is actually a transfer (has both from and to accounts)
    if (t.from_account_id && t.to_account_id) {
      if (isInvestmentType(fromType) && t.asset_quantity) {
        // Transfer from investment account - show native units for outflow
        outflow = t.asset_quantity // Native units for outflow
        inflow = formatFiatAmount(t.fiat_amount) // Fiat amount for inflow
      } else {
        // Regular transfer between cash accounts
        outflow = formatFiatAmount(t.amount) // Amount leaving source account
        inflow = formatFiatAmount(t.fiat_amount ?? t.amount) // Amount entering destination account
      }
    } else {
      // Actual investment transaction (buy/sell)
      if (isCashType(fromType) && isInvestmentType(toType)) {
        // Buy: cash -> investment
        outflow = formatFiatAmount(t.amount) // fiat amount
        inflow = t.asset_quantity // native units
      } else if (isInvestmentType(fromType) && isCashType(toType)) {
        // Sell: investment -> cash
        outflow = t.asset_quantity // native units
        inflow = formatFiatAmount(t.amount) // fiat amount
      }
    }
  }
  
  return { outflow, inflow }
}

const { outflow: initialOutflow, inflow: initialInflow } = getEditAmounts(props.transaction)



const editModel = reactive({
  id: props.transaction.id,
  date: props.transaction.date,
  from_account_id: props.transaction.from_account_id || '',
  to_account_id: props.transaction.to_account_id || '',
  payee: props.transaction.payee || '',
  categoryText: props.transaction.transaction_type === 'transfer' ? 'Transfer' : (props.transaction.budget_category?.name || props.transaction.payee || ''),
  selectedCategory: props.transaction.budget_category || null,
  outflow: initialOutflow,
  inflow: initialInflow
})

// Validation logic for edit mode
const validationErrors = reactive({
  category: false,
  fromAccount: false,
  toAccount: false,
  outflow: false,
  inflow: false,
  sameAccount: false,
  multipleTags: false
})

const validateEditForm = () => {
  // Reset errors
  Object.keys(validationErrors).forEach(key => {
    validationErrors[key as keyof typeof validationErrors] = false
  })

  let isValid = true

  // Rule 1: No transfers to the same account
  if (isTransfer.value && editModel.from_account_id && editModel.to_account_id && editModel.from_account_id === editModel.to_account_id) {
    validationErrors.sameAccount = true
    validationErrors.toAccount = true
    isValid = false
  }

  // Rule 2: Category field is mandatory for outflows, but allow existing outflow transactions
  if (isCurrentlyOutflow.value && !editModel.selectedCategory?.id) {
    // For existing outflow transactions, don't require category re-selection
    if (props.transaction.transaction_type === 'outflow') {
      // Category is already set for this transaction, validation should pass
    } else {
      validationErrors.category = true
      isValid = false
    }
  }

  // Rule 3: From account is always required
  if (!editModel.from_account_id) {
    validationErrors.fromAccount = true
    isValid = false
  }

  // Rule 4: For transfers, to account is required
  if (isCurrentlyTransfer.value && !editModel.to_account_id) {
    validationErrors.toAccount = true
    isValid = false
  }

  // Rule 5: Single tag validation for outflow transactions
  if (isCurrentlyOutflow.value && editModel.payee && editModel.payee.includes(',')) {
    validationErrors.multipleTags = true
    isValid = false
  }

  // Rule 6: Amount validation based on current edit transaction type
  // For outflow transactions: outflow is required, inflow is optional
  if (isCurrentlyOutflow.value && (!editModel.outflow || editModel.outflow <= 0)) {
    validationErrors.outflow = true
    isValid = false
  }

  // For inflow transactions: inflow is required, outflow is optional
  if (isCurrentlyInflow.value && (!editModel.inflow || editModel.inflow <= 0)) {
    validationErrors.inflow = true
    isValid = false
  }

  if (isCurrentlyTransfer.value) {
    if (!editModel.outflow || editModel.outflow <= 0) {
      validationErrors.outflow = true
      isValid = false
    }
    if (!editModel.inflow || editModel.inflow <= 0) {
      validationErrors.inflow = true
      isValid = false
    }
  }

  // Edge case: In edit mode, we know the transaction type from props.transaction.transaction_type
  // This edge case should only apply to new transactions where no type is determined yet
  // For existing transactions, we should rely on the actual transaction type above

  return isValid
}

// Track unsaved changes for beforeunload warning
const hasUnsavedChanges = computed(() => {
  if (!isEditing.value) return false
  
  const { outflow: originalOutflow, inflow: originalInflow } = getEditAmounts(props.transaction)
  
  // Check if any field has changed from original
  return (
    editModel.date !== props.transaction.date ||
    editModel.from_account_id !== (props.transaction.from_account_id || '') ||
    editModel.to_account_id !== (props.transaction.to_account_id || '') ||
    editModel.payee !== (props.transaction.payee || '') ||
    editModel.selectedCategory?.id !== props.transaction.budget_category?.id ||
    editModel.outflow !== originalOutflow ||
    editModel.inflow !== originalInflow ||
    editModel.categoryText !== (props.transaction.budget_category?.name || props.transaction.payee || '')
  )
})

// Beforeunload warning for unsaved changes
const handleBeforeUnload = (event: BeforeUnloadEvent) => {
  if (hasUnsavedChanges.value) {
    event.preventDefault()
    event.returnValue = 'You have unsaved changes. Are you sure you want to leave this page? Unsaved data may be lost.'
    return event.returnValue
  }
}

const rowRef = ref<HTMLElement | null>(null)
const categoryRef = ref<HTMLElement | null>(null)

// Click outside handler to save when clicking outside editing row
const handleClickOutside = async (event: MouseEvent) => {
  if (!isEditing.value) return
  
  const target = event.target as HTMLElement
  if (!target) return
  
  // Don't save if clicking inside the row (including buttons, inputs, etc.)
  if (rowRef.value && rowRef.value.contains(target)) return
  
  // Don't save if clicking on dropdowns or menus (they might be positioned outside the row)
  const isInDropdown = target.closest('.absolute') || 
                       target.closest('[role="menu"]') || 
                       target.closest('[role="listbox"]') ||
                       target.closest('[role="combobox"]') ||
                       target.closest('.z-20') ||
                       target.closest('.z-50') ||
                       target.closest('.date-picker-dropdown') ||
                       target.closest('.date-range-picker-dropdown')
  
  if (isInDropdown) return
  
  // Save when clicking outside the row
  await save()
}

// Click outside handler to close the category dropdown when open
const handleCategoryClickOutside = (event: MouseEvent) => {
  if (!selector.open) return
  const target = event.target as HTMLElement | null
  if (!target || !categoryRef.value) return
  if (categoryRef.value.contains(target)) return
  selector.open = false
}

onMounted(() => {
  window.addEventListener('beforeunload', handleBeforeUnload)
  document.addEventListener('click', handleClickOutside)
  document.addEventListener('click', handleCategoryClickOutside)
  window.addEventListener('resize', updateWindowWidth)
  updateWindowWidth()
})

onUnmounted(() => {
  window.removeEventListener('beforeunload', handleBeforeUnload)
  document.removeEventListener('click', handleClickOutside)
  document.removeEventListener('click', handleCategoryClickOutside)
  window.removeEventListener('resize', updateWindowWidth)
})

// Reactive validation - clear errors when fields are filled
watch(() => editModel.from_account_id, (newValue) => {
  if (newValue) {
    validationErrors.fromAccount = false
  }
})

watch(() => editModel.to_account_id, (newValue) => {
  if (newValue && editModel.from_account_id !== newValue) {
    validationErrors.toAccount = false
    validationErrors.sameAccount = false
  }
  // Check for same account error
  if (newValue && editModel.from_account_id === newValue) {
    validationErrors.sameAccount = true
    validationErrors.toAccount = true
  }
})

watch(() => editModel.selectedCategory, (newValue) => {
  if (newValue?.id) {
    validationErrors.category = false
  }
})

// Watch for transaction type changes via category selector
watch(() => selector.search, (newValue) => {
  // Clear category error when Inflow, Transfer, or any category is selected
  if (newValue === 'Inflow' || newValue === 'Transfer') {
    validationErrors.category = false
  }
})

// Also watch for category text changes that indicate type selection
watch(() => editModel.categoryText, (newValue) => {
  // Clear category error when any valid transaction type is set
  if (newValue === 'Inflow' || newValue === 'Transfer' || (newValue && newValue.length > 0)) {
    validationErrors.category = false
  }
})

// Clear amount errors based on current edit transaction type
watch([() => currentEditType.value, () => editModel.selectedCategory, () => editModel.categoryText], ([currentType]) => {
  if (currentType === 'inflow') {
    // Only inflow amount is required
    validationErrors.outflow = false
    validationErrors.category = false // Inflow doesn't need category
    if (editModel.inflow && editModel.inflow > 0) {
      validationErrors.inflow = false
    }
  } else if (currentType === 'outflow') {
    // Only outflow amount is required  
    validationErrors.inflow = false
    if (editModel.outflow && editModel.outflow > 0) {
      validationErrors.outflow = false
    }
  } else if (currentType === 'transfer') {
    // Both amounts required for transfers - clear errors only if values exist
    validationErrors.category = false // Transfer doesn't need category
    if (editModel.outflow && editModel.outflow > 0) {
      validationErrors.outflow = false
    }
    if (editModel.inflow && editModel.inflow > 0) {
      validationErrors.inflow = false
    }
  }
})

watch(() => editModel.outflow, (newValue) => {
  if (newValue && newValue > 0) {
    validationErrors.outflow = false
  }
})

watch(() => editModel.inflow, (newValue) => {
  if (newValue && newValue > 0) {
    validationErrors.inflow = false
  }
})

// Clear multiple tags error when user fixes the issue
watch(() => editModel.payee, (newValue) => {
  if (isCurrentlyOutflow.value && newValue && !newValue.includes(',')) {
    validationErrors.multipleTags = false
  }
})

// Unit hints and steps
const decimalsFor = (acc?: any) => {
  if (!acc) return 2
  const type = acc.account_type_id
  if (type === 'stocks') return 4
  if (type === 'crypto') return 8
  if (type === 'commodities') return 3
  if (type === 'forex') return 2
  return 2
}

const stepFor = (acc?: any) => Number('0.' + '0'.repeat(Math.max(decimalsFor(acc) - 1, 0)) + '1')
const outStep = computed(() => stepFor())
const inStep = computed(() => stepFor())

// Note: symbolForAccount function already exists above (line 232)

// Get account objects for hint calculation
const fromAccount = computed(() => accounts.value.find(a => a.id === props.transaction.from_account_id))
const toAccount = computed(() => accounts.value.find(a => a.id === props.transaction.to_account_id))

// Account options for searchable dropdowns
const accountOptions = computed(() => 
  accounts.value.map(account => ({
    value: account.id,
    label: account.name || 'Loading...'
  }))
)

// Account options for "To" field with "To: " prefix for transfers
const toAccountOptions = computed(() => 
  accounts.value.map(account => ({
    value: account.id,
    label: isCurrentlyTransfer.value ? `To: ${account.name || 'Loading...'}` : (account.name || 'Loading...')
  }))
)

const outHint = computed(() => {
  if (!fromAccount.value) return ''
  return symbolForAccount(fromAccount.value)
})

const inHint = computed(() => {
  if (toAccount.value) return symbolForAccount(toAccount.value)
  if (isInflow.value || isOutflow.value) return symbolForAccount(fromAccount.value)
  return ''
})

// Note: Using plain number inputs with unit hints below for all transaction types

// Note: Using direct v-model.number binding instead of formatted computed properties

const resetEditModel = () => {
  const { outflow: freshOutflow, inflow: freshInflow } = getEditAmounts(props.transaction)

  editModel.id = props.transaction.id
  editModel.date = props.transaction.date
  editModel.from_account_id = props.transaction.from_account_id || ''
  editModel.to_account_id = props.transaction.to_account_id || ''
  editModel.payee = props.transaction.payee || ''
  editModel.categoryText = props.transaction.transaction_type === 'transfer'
    ? 'Transfer'
    : (props.transaction.budget_category?.name || props.transaction.payee || '')
  editModel.selectedCategory = props.transaction.budget_category || null
  editModel.outflow = freshOutflow
  editModel.inflow = freshInflow

  // Ensure category is properly set for outflow transactions (including balance adjustments)
  if (props.transaction.transaction_type === 'outflow' && props.transaction.budget_category) {
    editModel.selectedCategory = props.transaction.budget_category
  }

  // Additional check: if transaction has budget_category_id but selectedCategory is not set
  if (props.transaction.budget_category_id && !editModel.selectedCategory) {
    const category = categories.value.find(c => c.id === props.transaction.budget_category_id)
    if (category) {
      editModel.selectedCategory = category
    }
  }

  // Initialize selector search with current transaction state
  if (props.transaction.transaction_type === 'inflow') {
    selector.search = 'Inflow'
  } else if (props.transaction.transaction_type === 'transfer') {
    selector.search = 'Transfer'
  } else if (props.transaction.budget_category) {
    selector.search = props.transaction.budget_category.name || ''
  } else {
    selector.search = ''
  }

  // Clear any validation errors
  Object.keys(validationErrors).forEach(key => {
    validationErrors[key as keyof typeof validationErrors] = false
  })
}

const startEdit = async () => {
  // Fetch categories when starting to edit
  await fetchCategories()

  // Reset form state to current transaction
  resetEditModel()

  emit('edit', props.transaction.id)
}

const cancel = () => {
  // Discard any edits and exit edit mode
  resetEditModel()
  emit('edit', '')
}

const deleteTransaction = async () => {
  const confirmed = await confirm('Are you sure you want to delete this transaction?', {
    title: 'Delete Transaction',
    confirmText: 'Delete',
    cancelText: 'Cancel',
    variant: 'danger'
  })
  
  if (confirmed) {
    try {
      await remove(props.transaction.id)
      emit('edit', '') // Exit edit mode
      emit('refresh') // Refresh the transaction list
      toast.success('Transaction deleted')
    } catch (error) {
      console.error('Failed to delete transaction:', error)
      toast.error('Failed to delete transaction. Please try again.')
    }
  }
}

const { update } = useTransactions()
const toggleStar = async () => {
  await update(props.transaction.id, { is_starred: !props.transaction.is_starred })
}

// Date picker state and handlers
const showDatePicker = ref(false)
const dateTextInput = ref<HTMLInputElement | null>(null)

const handleDateInput = (event: Event) => {
  const target = event.target as HTMLInputElement
  let value = target.value
  
  // Remove non-digit and non-dot characters
  value = value.replace(/[^\d.]/g, '')
  
  // Auto-format as user types: DD.MM.YYYY
  if (value.length > 2 && value[2] !== '.') {
    value = value.slice(0, 2) + '.' + value.slice(2)
  }
  if (value.length > 5 && value[5] !== '.') {
    value = value.slice(0, 5) + '.' + value.slice(5)
  }
  
  // Limit to DD.MM.YYYY format (10 characters)
  if (value.length > 10) {
    value = value.slice(0, 10)
  }
  
  // Update input value
  target.value = value
  
  // Parse and update model if valid
  const parsed = parseDDMMYYYY(value)
  if (parsed) {
    editModel.date = parsed
  }
}

const handleDateBlur = (event: Event) => {
  const target = event.target as HTMLInputElement
  const parsed = parseDDMMYYYY(target.value)
  
  // If invalid, revert to current date or format current date
  if (!parsed && target.value) {
    target.value = formatDate(editModel.date)
  } else if (parsed) {
    editModel.date = parsed
    target.value = formatDate(parsed)
  } else {
    target.value = formatDate(editModel.date)
  }
}

const handleDatePickerSelect = (date: string) => {
  editModel.date = date
  showDatePicker.value = false
  // Update the text input display
  if (dateTextInput.value) {
    dateTextInput.value.value = formatDate(date)
  }
}

// Handle Enter key in amount fields to save transaction
const handleAmountEnter = () => {
  save()
}

const save = async () => {
  // Validate form before saving
  if (!validateEditForm()) {
    return // Don't save if validation fails
  }

  const updates: Partial<Transaction> = {
    date: editModel.date,
    from_account_id: editModel.from_account_id || undefined,
    to_account_id: editModel.to_account_id || undefined,
    payee: !isTransfer.value && !isInvestment.value ? editModel.payee : props.transaction.payee,
    // Fallback to original category id when list joins are incomplete/stale.
    budget_category_id: editModel.selectedCategory?.id ?? props.transaction.budget_category_id ?? undefined,
  }

  // Check if user wants this to be a transfer (regardless of original transaction type)
  if (editModel.categoryText === 'Transfer') {
    ;updates.transaction_type = 'transfer'
    const out = Number(editModel.outflow || 0)
    const inf = Number(editModel.inflow || 0)
    
    // Check if this is a transfer from an investment account
    const fromType = props.transaction.from_account?.account_type_id
    
    // For transfers from/to investment accounts, we need asset_price for conversion
    // If asset_price is null, try to calculate it from existing data
    let assetPrice = props.transaction.asset_price
    const toType = props.transaction.to_account?.account_type_id
    
    if (isInvestmentType(fromType) && props.transaction.asset_quantity && props.transaction.amount) {
      if (!assetPrice) {
        // Calculate asset price from existing data: amount / asset_quantity
        assetPrice = props.transaction.amount / props.transaction.asset_quantity
      }
    } else if (isInvestmentType(toType) && props.transaction.asset_quantity && props.transaction.fiat_amount) {
      if (!assetPrice) {
        // Calculate asset price from existing data: fiat_amount / asset_quantity
        assetPrice = props.transaction.fiat_amount / props.transaction.asset_quantity
      }
    }
    
    if (isInvestmentType(fromType) && assetPrice) {
      // Transfer from investment account - handle native units and fiat conversion
      if (out > 0) {
        // Convert outflow native units to fiat for amount field
        const outflowFiatAmount = out * assetPrice
        updates.amount = outflowFiatAmount // Amount leaving source account (in fiat)
        // For transfers, preserve the original inflow amount if user didn't change it
        if (inf > 0) {
          updates.fiat_amount = inf // User entered a new inflow amount
        } else {
          updates.fiat_amount = props.transaction.fiat_amount // Preserve original inflow amount
        }
        
        // Store native units in asset_quantity for display
        ;updates.asset_quantity = out
        ;updates.asset_price = assetPrice
        ;updates.asset_symbol = props.transaction.asset_symbol
      }
    } else if (isInvestmentType(toType)) {
      // Transfer to investment account - handle native units and fiat conversion
      if (inf > 0) {
        // Store native units in asset_quantity
        ;updates.asset_quantity = inf
        
        // Calculate fiat amount only if we have asset_price
        if (assetPrice) {
          const inflowFiatAmount = inf * assetPrice
          updates.fiat_amount = inflowFiatAmount // Amount entering destination account (in fiat equivalent)
          ;updates.asset_price = assetPrice
        } else {
          // Preserve original fiat_amount if no price available
          updates.fiat_amount = props.transaction.fiat_amount
        }
        
        // Handle outflow amount
        if (out > 0) {
          updates.amount = out // User entered a new outflow amount
        } else {
          updates.amount = props.transaction.amount // Preserve original outflow amount
        }
        
        // Preserve asset symbol
        ;updates.asset_symbol = props.transaction.asset_symbol
      }
    } else {
      // Regular transfer between cash accounts
      if (out > 0) {
        updates.amount = out // Amount leaving source account
        updates.fiat_amount = inf > 0 ? inf : out // Amount entering destination account
      }
    }
  } else if (isTransfer.value) {
    const out = Number(editModel.outflow || 0)
    const inf = Number(editModel.inflow || 0)
    
    // Check if this is a transfer to/from investment account
    const fromType = props.transaction.from_account?.account_type_id
    const toType = props.transaction.to_account?.account_type_id
    let assetPrice = props.transaction.asset_price
    
    // Calculate asset price if missing
    if (isInvestmentType(fromType) && props.transaction.asset_quantity && props.transaction.amount && !assetPrice) {
      assetPrice = props.transaction.amount / props.transaction.asset_quantity
    } else if (isInvestmentType(toType) && props.transaction.asset_quantity && props.transaction.fiat_amount && !assetPrice) {
      assetPrice = props.transaction.fiat_amount / props.transaction.asset_quantity
    }
    
    if (isInvestmentType(fromType)) {
      // Transfer from investment account - outflow is native units
      if (out > 0) {
        ;updates.asset_quantity = out
        if (assetPrice) {
          updates.amount = out * assetPrice // Convert to fiat
          ;updates.asset_price = assetPrice
        } else {
          updates.amount = props.transaction.amount
        }
        ;updates.asset_symbol = props.transaction.asset_symbol
      }
      if (inf > 0) {
        updates.fiat_amount = inf // Fiat amount entering destination
      } else {
        updates.fiat_amount = props.transaction.fiat_amount
      }
    } else if (isInvestmentType(toType)) {
      // Transfer to investment account - inflow is native units
      if (inf > 0) {
        ;updates.asset_quantity = inf // Native units
        if (assetPrice) {
          updates.fiat_amount = inf * assetPrice // Convert to fiat
          ;updates.asset_price = assetPrice
        } else {
          updates.fiat_amount = props.transaction.fiat_amount
        }
        ;updates.asset_symbol = props.transaction.asset_symbol
      }
      if (out > 0) {
        updates.amount = out // Fiat amount leaving source
      } else {
        updates.amount = props.transaction.amount
      }
    } else {
      // Regular cash-to-cash transfer
      if (out > 0) {
        updates.amount = out // Amount leaving source account
        updates.fiat_amount = inf > 0 ? inf : out // Amount entering destination account
      }
    }
  } else if (isInvestment.value) {
    const fiat = Number(editModel.outflow || 0)
    const qty = Number(editModel.inflow || 0)
    if (fiat > 0) {
      updates.amount = fiat
      updates.fiat_amount = fiat
    }
    if (qty > 0) {
      ;updates.asset_quantity = qty
    }
    // Preserve original asset_price and asset_symbol - don't recalculate
    // These represent the historical price at transaction time
    ;updates.asset_price = props.transaction.asset_price
    ;updates.asset_symbol = props.transaction.asset_symbol
  } else {
    // Determine transaction type based on category selection, not just amounts
    const hasSelectedCategory = editModel.selectedCategory?.id
    const inflow = Number(editModel.inflow || 0)
    const outflow = Number(editModel.outflow || 0)
    
    if (hasSelectedCategory || (outflow > 0 && !hasSelectedCategory && props.transaction.transaction_type === 'outflow')) {
      // If a category is selected OR this is an existing outflow transaction with outflow amount, this is an outflow transaction
      ;updates.transaction_type = 'outflow'
      // For investment account outflows, handle native units vs fiat separately
      if (props.transaction.asset_quantity) {
        // Investment account: outflow is native units
        ;updates.asset_quantity = outflow // Native units (user input)
        ;updates.asset_price = props.transaction.asset_price // Historical price
        ;updates.asset_symbol = props.transaction.asset_symbol
        // Calculate fiat amount: native units × original price
        const outflowFiatAmount = outflow * (props.transaction.asset_price || 0)
        updates.amount = outflowFiatAmount // Primary outflow amount
        
        // Handle secondary inflow amount if provided
    if (inflow > 0) {
          // For investment outflows, inflow is already in native units
          // Calculate fiat equivalent for display and store in fiat_amount field
          const inflowFiatAmount = inflow * (props.transaction.asset_price || 0)
          updates.fiat_amount = inflowFiatAmount // Set inflow amount for display
          // Store the native amount directly in memo to preserve precision
          const memo = `secondary_native:${inflow.toFixed(8)}`
          updates.memo = memo
        } else {
          // No secondary inflow, ensure fiat_amount field is 0
          updates.fiat_amount = 0
        }
      } else {
        // Regular fiat outflow: save amounts exactly as entered (like transfers)
        updates.amount = outflow        // Outflow amount (always in 'amount' field)
        updates.fiat_amount = inflow    // Inflow amount (always in 'fiat_amount' field)
      }

    } else if (editModel.categoryText === 'Inflow' || (inflow > 0 && !hasSelectedCategory)) {
      ;updates.transaction_type = 'inflow'
      // For investment account inflows, handle native units vs fiat separately
      if (props.transaction.asset_quantity) {
        // Investment account: inflow is native units
        const originalQuantity = props.transaction.asset_quantity
        const originalFiat = props.transaction.fiat_amount || 0
        const assetPrice = props.transaction.asset_price

        ;updates.asset_quantity = inflow // Native units (user input)
        ;updates.asset_price = assetPrice // Historical price
        ;updates.asset_symbol = props.transaction.asset_symbol

        // Calculate fiat amount based on available data
        let newFiatAmount: number
        if (assetPrice && assetPrice > 0) {
          // asset_price available: calculate normally
          newFiatAmount = inflow * assetPrice
        } else if (originalQuantity > 0 && originalFiat > 0) {
          // No asset_price but have original values: scale proportionally
          // This handles Starting Balance transactions where price wasn't recorded
          newFiatAmount = originalFiat * (inflow / originalQuantity)
        } else {
          // No data to calculate from
          newFiatAmount = 0
        }
        updates.fiat_amount = newFiatAmount // Fiat equivalent for display

        // Handle secondary outflow amount if provided
        if (outflow > 0) {
          // For investment inflows, outflow is already in native units
          // Calculate fiat equivalent for display and store in amount field
          let outflowFiatAmount: number
          if (assetPrice && assetPrice > 0) {
            outflowFiatAmount = outflow * assetPrice
          } else if (originalQuantity > 0 && originalFiat > 0) {
            // Scale proportionally using derived price
            const derivedPrice = originalFiat / originalQuantity
            outflowFiatAmount = outflow * derivedPrice
          } else {
            outflowFiatAmount = 0
          }
          updates.amount = outflowFiatAmount // Set outflow amount for display
          // Store the native amount directly in memo to preserve precision
          const memo = `secondary_native:${outflow.toFixed(8)}`
          updates.memo = memo
        } else {
          // No secondary outflow, ensure amount field is 0
          updates.amount = 0
        }
      } else {
        // Regular fiat inflow: save amounts exactly as entered (like transfers)
        updates.amount = outflow        // Outflow amount (always in 'amount' field)
        updates.fiat_amount = inflow    // Inflow amount (always in 'fiat_amount' field)
      }
    }
    // Note: Removed old logic that only looked at amounts - now we prioritize category selection
  }

  try {
    await update(props.transaction.id, updates)
  } catch (error) {
    console.error('Failed to update transaction:', error)
    toast.error('Failed to save transaction. Please try again.')
  } finally {
    // Always close edit mode to avoid stale edit state after filtered list re-renders.
    emit('edit', '')
  }
}
</script>

<style scoped>
/* Hide number input spinner arrows */
.no-spinner::-webkit-outer-spin-button,
.no-spinner::-webkit-inner-spin-button {
  -webkit-appearance: none;
  margin: 0;
}

.no-spinner[type=number] {
  -moz-appearance: textfield;
  appearance: textfield;
}

/* Error styling */
.error-border {
  border-color: #ef4444 !important;
  box-shadow: 0 0 0 1px #ef4444;
}

.error-text {
  color: #ef4444;
  font-size: 0.75rem;
  margin-top: 0.25rem;
}

/* Star hover fill effect */
.star-button:hover svg {
  fill: currentColor;
  opacity: 0.5;
}

.star-button:hover svg[fill="currentColor"] {
  opacity: 1;
}
</style>

<!-- Unscoped styles for row backgrounds, hover states, and rounded corners -->
<style>
/* Light mode: Even rows with colored background */
html:not(.dark) tr.transaction-row-even td {
  background-color: #e6e6e6 !important;
}

/* Light mode: Odd rows transparent */
html:not(.dark) tr.transaction-row-odd td {
  background-color: transparent !important;
}

/* Dark mode: Even rows */
html.dark tr.transaction-row-even td {
  background-color: #171717 !important;
}

/* Dark mode: Odd rows transparent */
html.dark tr.transaction-row-odd td {
  background-color: transparent !important;
}

/* Light mode: Hover states - both even and odd rows get blue hover */
/* Only apply on devices that support proper hover (desktop with mouse) */
@media (hover: hover) {
  html:not(.dark) tr.transaction-row-even:hover td,
  html:not(.dark) tr.transaction-row-odd:hover td {
    background-color: #dbeafe !important;
  }

  /* Dark mode: Hover states */
  html.dark tr.transaction-row-even:hover td,
  html.dark tr.transaction-row-odd:hover td {
    background-color: #1f2937 !important;
  }
}

/* Rounded corners - subtle rounded corners like a rectangle */
tr.transaction-row td:first-child {
  border-top-left-radius: 0.5rem !important;
  border-bottom-left-radius: 0.5rem !important;
}

tr.transaction-row td:last-child {
  border-top-right-radius: 0.5rem !important;
  border-bottom-right-radius: 0.5rem !important;
}

/* Native units styling - smaller and lighter like accounts list */
html:not(.dark) tr.transaction-row td span.transaction-native-units {
  font-size: 10px !important;
  font-family: 'Montserrat', sans-serif !important;
  font-weight: 400 !important;
  color: #6b7280 !important;
  line-height: 1 !important;
  opacity: 1 !important;
}

html.dark tr.transaction-row td span.transaction-native-units {
  font-size: 10px !important;
  font-family: 'Montserrat', sans-serif !important;
  font-weight: 400 !important;
  color: #9ca3af !important;
  line-height: 1 !important;
  opacity: 1 !important;
}

/* Increase z-index when menu is active to ensure dropdown appears above other rows */
tr.transaction-row.menu-active {
  position: relative;
  z-index: 100 !important;
}

/* Ensure menu container has proper z-index in light mode */
html:not(.dark) tr.transaction-row.menu-active td {
  position: relative;
  z-index: 100 !important;
}

/* Increase z-index when row is in edit mode so dropdowns appear above other rows */
tr.transaction-row.editing-active {
  position: relative;
  z-index: 90 !important;
}

html:not(.dark) tr.transaction-row.editing-active td {
  position: relative;
  z-index: 90 !important;
}

/* Mobile layout styling - match row backgrounds */
html:not(.dark) tr.transaction-row-even td > div {
  background-color: #e6e6e6 !important;
  border-radius: 0.5rem !important;
}

html:not(.dark) tr.transaction-row-odd td > div {
  background-color: transparent !important;
  border-radius: 0.5rem !important;
}

html.dark tr.transaction-row-even td > div {
  background-color: #171717 !important;
  border-radius: 0.5rem !important;
}

html.dark tr.transaction-row-odd td > div {
  background-color: transparent !important;
  border-radius: 0.5rem !important;
}

/* Mobile layout hover states */
/* Only apply on devices that support proper hover (desktop with mouse) */
@media (hover: hover) {
  html:not(.dark) tr.transaction-row-even:hover td > div,
  html:not(.dark) tr.transaction-row-odd:hover td > div {
    background-color: #dbeafe !important;
  }

  html.dark tr.transaction-row-even:hover td > div,
  html.dark tr.transaction-row-odd:hover td > div {
    background-color: #1f2937 !important;
  }
}
</style>
