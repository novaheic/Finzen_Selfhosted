<template>
  <div class="px-8 pt-2 pb-16 max-[549px]:px-4">
    <!-- Header: month navigation + KPIs -->
    <div class="card p-6 mb-4">
      <div class="grid grid-cols-3 max-[1190px]:grid-cols-2 max-[920px]:grid-cols-2 budget-header-grid items-center gap-6">
        <!-- Left: Month Selector -->
        <div class="flex items-center gap-4 max-[1350px]:gap-1 budget-month-selector">
          <button
            class="sidebar-item basic3d-light dark:basic3d-dark dashboard-control w-8 h-8 rounded-full flex items-center justify-center text-sm disabled:opacity-40 disabled:cursor-not-allowed p-0 budget-month-button"
            :disabled="!canGoPrev"
            @click="onPrevMonth"
          >
            <svg class="w-4 h-4" fill="currentColor" viewBox="0 0 16 16">
              <path d="M10 2L3 8l7 6V2z"/>
            </svg>
          </button>
          <div class="text-center min-w-[120px] max-[1350px]:min-w-[100px] budget-month-display">
            <div class="text-3xl font-bold font-montserrat leading-none text-gray-900 dark:text-gray-100 budget-month-label">{{ monthLabel }}</div>
            <div class="text-2xl font-bold font-montserrat text-gray-500 dark:text-gray-400 -mt-0.5 text-center leading-none budget-year-label">{{ yearLabel }}</div>
          </div>
          <button class="sidebar-item basic3d-light dark:basic3d-dark dashboard-control w-8 h-8 rounded-full flex items-center justify-center text-sm p-0 budget-month-button" @click="nextMonth">
            <svg class="w-4 h-4" fill="currentColor" viewBox="0 0 16 16">
              <path d="M6 2v12l7-6-7-6z"/>
            </svg>
          </button>
        </div>

        <!-- Center: Budget/Spend Bars -->
        <div class="flex items-start gap-14 max-[1350px]:gap-8 justify-center budget-bars-container">
          <!-- Left to budget -->
          <div class="min-w-[240px] max-[1350px]:min-w-[200px] max-[1190px]:min-w-0 max-[920px]:min-w-0 budget-bar-item">
            <div class="text-sm font-semibold font-montserrat budget-bar-text">
              <span :class="{ 'text-loss': leftToBudget < 0, 'text-gray-900 dark:text-gray-100': leftToBudget >= 0 }">{{ fmt(leftToBudget) }}</span>
              <span class="text-gray-600 dark:text-gray-400 font-normal"> left to budget</span>
            </div>
            <div class="mt-1.5 h-2.5 w-56 min-[1920px]:w-80 max-[1350px]:w-48 max-[1190px]:w-44 max-[920px]:w-44 bg-[#D1D5DB] dark:bg-[#374151] rounded-full overflow-hidden budget-bar-width">
              <div class="h-2.5 rounded-full" :style="{ width: budgetedBarWidth, backgroundColor: budgetedBarColor }"></div>
            </div>
            <div class="mt-1.5 text-xs font-montserrat text-gray-500 dark:text-gray-400 budget-bar-subtext">Budgeted {{ budgetedPercentLabel }} of avail. balance.</div>
          </div>

          <!-- Left to spend -->
          <div class="min-w-[240px] max-[1350px]:min-w-[200px] max-[1190px]:min-w-0 max-[920px]:min-w-0 budget-bar-item">
            <div class="text-sm font-semibold font-montserrat budget-bar-text">
              <span :class="{ 'text-loss': leftToSpend < 0, 'text-gray-900 dark:text-gray-100': leftToSpend >= 0 }">{{ fmt(leftToSpend) }}</span>
              <span class="text-gray-600 dark:text-gray-400 font-normal"> left to spend</span>
            </div>
            <div class="mt-1.5 h-2.5 w-56 min-[1920px]:w-80 max-[1350px]:w-48 max-[1190px]:w-44 max-[920px]:w-44 bg-[#D1D5DB] dark:bg-[#374151] rounded-full overflow-hidden budget-bar-width">
              <div class="h-2.5 rounded-full" :style="{ width: spentBarWidth, backgroundColor: spentBarColor }"></div>
            </div>
            <div class="mt-1.5 text-xs font-montserrat text-gray-500 dark:text-gray-400 budget-bar-subtext">Spent {{ spentPercentLabel }} of your budget.</div>
          </div>
        </div>

        <!-- Right: Net Income -->
        <div class="flex justify-end budget-disc-income">
          <div class="min-w-[220px] max-[1350px]:min-w-[180px]">
            <div class="flex items-baseline mb-2 gap-4 max-[1350px]:gap-3 budget-disc-income-row">
              <span class="text-sm font-semibold font-montserrat text-gray-600 dark:text-gray-400 budget-disc-income-label">Disc. Income</span>
              <span class="text-sm font-semibold font-montserrat text-gray-900 dark:text-gray-100 ml-auto budget-disc-income-value">{{ fmt(netIncome) }}</span>
            </div>
            <div class="space-y-0.3">
              <div class="flex items-baseline gap-4 max-[1350px]:gap-3 budget-disc-income-row">
                <span class="text-xs font-montserrat text-gray-600 dark:text-gray-400 budget-disc-income-label">Inflows</span>
                <span class="text-xs font-montserrat text-profit ml-auto budget-disc-income-value">{{ fmt(totalInflows) }}</span>
              </div>
              <div class="flex items-baseline gap-4 max-[1350px]:gap-3 budget-disc-income-row">
                <span class="text-xs font-montserrat text-gray-600 dark:text-gray-400 budget-disc-income-label">Outflows</span>
                <span class="text-xs font-montserrat text-loss ml-auto budget-disc-income-value">{{ fmt(totalOutflows) }}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Table -->
    <div ref="budgetTableContainer" class="pt-2 pb-4">
      <table class="min-w-full text-sm budget-table">
        <thead class="sticky top-0 z-[60] bg-[#ECECEC] dark:bg-[#1B1B1B]">
          <tr class="text-xs font-montserrat font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider">
            <th class="text-left px-4 max-[1514px]:px-2 pb-3 w-72 max-[1514px]:w-56">Category</th>
            <th class="text-right px-4 max-[1514px]:px-2 pb-3 w-36 max-[1514px]:w-28">Budgeted</th>
            <th class="text-right px-4 max-[1514px]:px-2 max-[1214px]:px-0 max-[1214px]:pr-0 pb-3 w-36 max-[1514px]:w-28 max-[1070px]:w-auto max-[1070px]:whitespace-nowrap">
              <div class="flex items-center justify-end gap-1.5">
                <span>Carry</span>
                <div class="relative group">
                  <svg class="w-3.5 h-3.5 text-gray-400 dark:text-gray-500 cursor-help" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  <div class="absolute right-0 z-10 mt-1 w-64 p-2 rounded bg-gray-900 dark:bg-zinc-800 text-white text-xs shadow-lg opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none normal-case font-normal">
                    Overspend/remaining budget from last month
                  </div>
                </div>
              </div>
            </th>
            <th class="text-right px-4 max-[1514px]:px-2 max-[1214px]:px-0 pb-3 w-36 max-[1514px]:w-28 max-[1070px]:w-auto max-[1070px]:whitespace-nowrap">Spent</th>
            <th class="text-right px-4 max-[1514px]:px-2 max-[1214px]:px-0 max-[1214px]:pl-0 pb-3 w-36 max-[1514px]:w-28 max-[1070px]:w-auto max-[1070px]:whitespace-nowrap">Balance</th>
            <th class="text-left pl-32 max-[1619px]:pl-8 max-[1514px]:pl-4 pr-4 max-[1514px]:pr-2 pb-3">
              <div class="flex items-center justify-end gap-3">
                <span class="max-[1659px]:hidden mr-auto">% spent</span>
                  
                <button 
                  class="sidebar-item basic3d-light dark:basic3d-dark dashboard-control text-xs py-1 px-3 normal-case hidden min-[1135px]:block max-[1023px]:block max-[509px]:hidden"
                  @click="sortMode = !sortMode"
                >
                  {{ sortMode ? 'Done Sorting' : 'Sort' }}
                </button>
                <button 
                  class="sidebar-item basic3d-light dark:basic3d-dark dashboard-control text-xs py-1 normal-case whitespace-nowrap"
                  @click="openModal = true"
                >
                  <svg class="w-3.5 h-3.5 max-[1059px]:mr-0 mr-1.5" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <circle cx="8" cy="8" r="7" stroke="currentColor" stroke-width="1.5" fill="none"/>
                    <path d="M8 5v6M5 8h6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
                  </svg>
                  <span class="add-category-text">Add Category</span>
                </button>
              </div>
            </th>
          </tr>
        </thead>
        <!-- Non-sort mode: plain tbody with v-for (simplest and reliable) -->
         <tbody v-if="!sortMode" class="budget-tbody">
           <template v-for="master in masters" :key="master.id">
             <tr class="master-row bg-[#E8E8E8] dark:bg-[#171717] cursor-pointer" :class="[isCollapsed(master.id) ? 'master-collapsed' : 'master-expanded', { 'menu-active': activeCategoryMenu === master.id }]" @click="toggleMasterCollapse(master.id)">
               <td class="px-4 max-[1514px]:px-2 py-3 font-montserrat">
                 <div class="flex items-center gap-2">
                   <svg :class="['w-4 h-4 transition-transform text-gray-700 dark:text-gray-300', isCollapsed(master.id) ? '' : 'rotate-90']" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                     <path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7"/>
                   </svg>
                   <template v-if="editingNameId === master.id">
                     <input class="px-2 py-1 w-48 flex-shrink-0 rounded bg-white dark:bg-zinc-700 text-gray-900 dark:text-gray-100 text-sm" v-model="nameDraft" @keydown.enter.prevent="commitRename(master.id)" @keydown.esc.prevent="cancelRename()" @click.stop :ref="setEditRef" />
                   </template>
                   <template v-else>
                     <button v-if="!isProtectedMaster(master)" @click.stop="goToTransactionsForMaster(master.id)" class="text-left cursor-pointer hover:underline text-[0.83rem] font-semibold text-gray-700 dark:text-gray-300">{{ master.name }}</button>
                     <button v-else @click.stop="goToTransactionsForMaster(master.id)" class="text-left cursor-pointer hover:underline text-[0.83rem] font-semibold text-gray-700 dark:text-gray-300">{{ master.name }}</button>
                   </template>
                 </div>
               </td>
               <td class="px-4 max-[1514px]:px-2 py-3 text-right font-montserrat text-[0.83rem] font-semibold text-gray-700 dark:text-gray-300" @click.stop>{{ fmt(groupBudget(master.id)) }}</td>
               <td class="px-4 max-[1514px]:px-2 max-[1214px]:px-0 max-[1214px]:pr-0 py-3 text-right font-montserrat text-[0.83rem] font-semibold text-gray-700 dark:text-gray-300" @click.stop>{{ fmt(groupSubtotal(master.id).prior) }}</td>
               <td class="px-4 max-[1514px]:px-2 max-[1214px]:px-0 py-3 text-right font-montserrat text-[0.83rem] max-[1070px]:text-[0.75rem] font-semibold text-gray-700 dark:text-gray-300" @click.stop>{{ fmt(groupSubtotal(master.id).spent) }}</td>
               <td class="px-4 max-[1514px]:px-2 max-[1214px]:px-0 max-[1214px]:pl-0 py-3 text-right font-montserrat text-[0.83rem] max-[1070px]:text-[0.75rem] font-semibold" :class="{ 'text-loss': groupBalanceEff(master.id) < 0, 'text-gray-700 dark:text-gray-300': groupBalanceEff(master.id) >= 0 }" @click.stop>{{ fmt(groupBalanceEff(master.id)) }}</td>
               <td class="pl-32 max-[1619px]:pl-8 max-[1514px]:pl-4 pr-4 max-[1514px]:pr-2 py-3 relative" @click.stop>
                 <div class="flex items-center gap-2">
                   <div class="h-2 w-48 min-[1920px]:w-72 min-[2560px]:w-96 min-[3440px]:w-[576px] max-[1349px]:w-32 max-[1168px]:w-24 rounded-full overflow-hidden" :class="groupTrackClass(master.id)">
                     <div class="h-2 rounded-full" :class="groupBarClass(master.id)" :style="{ width: groupBarWidth(master.id) }"></div>
                   </div>
                   <div class="text-xs font-montserrat text-gray-600 dark:text-gray-400">{{ groupPercentLabel(master.id) }}</div>
                   
                   <!-- Edit mode buttons (when renaming) -->
                   <template v-if="editingNameId === master.id">
                     <button class="text-xs font-montserrat text-blue-600 dark:text-blue-400 underline hover:no-underline ml-auto" @click.stop="commitRename(master.id)">Save</button>
                     <button class="text-xs font-montserrat text-gray-500 dark:text-gray-400 underline hover:no-underline" @click.stop="cancelRename()">Cancel</button>
                   </template>
                   
                   <!-- Three-dot menu (only show when not editing THIS category and not in sort mode) -->
                   <div v-if="editingNameId !== master.id && !sortMode && !isProtectedMaster(master)" class="relative ml-auto" @click.stop>
                     <button 
                       @click="toggleCategoryMenu(master.id)"
                       class="p-1 rounded-full hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors"
                       :class="{ 'bg-gray-200 dark:bg-gray-700': activeCategoryMenu === master.id }"
                     >
                       <svg class="w-3.5 h-3.5 text-gray-600 dark:text-gray-400" fill="currentColor" viewBox="0 0 20 20">
                         <path d="M10 6a2 2 0 110-4 2 2 0 010 4zM10 12a2 2 0 110-4 2 2 0 010 4zM10 18a2 2 0 110-4 2 2 0 010 4z"/>
                       </svg>
                     </button>

                     <!-- Actions Menu -->
                     <div v-if="activeCategoryMenu === master.id" 
                          class="absolute right-0 mt-2 w-40 bg-white dark:bg-gray-800 rounded-lg shadow-lg border border-gray-200 dark:border-gray-700 z-50"
                          @click.stop>
                       <div class="py-1">
                         <button 
                           @click="startRename(master); activeCategoryMenu = null"
                           class="block w-full text-left px-4 py-2 text-xs font-montserrat text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700"
                         >
                           Rename
                         </button>
                         <template v-if="isCurrentMonthSelected && !hasCurrentSubs(master.id)">
                           <hr class="my-1 border-gray-200 dark:border-gray-700">
                           <template v-if="canArchiveMaster(master)">
                             <button 
                               @click="archive(master); activeCategoryMenu = null"
                               class="block w-full text-left px-4 py-2 text-xs font-montserrat text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20"
                             >
                               Archive
                             </button>
                           </template>
                           <template v-else>
                             <button 
                               @click="removeMaster(master); activeCategoryMenu = null"
                               class="block w-full text-left px-4 py-2 text-xs font-montserrat text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20"
                             >
                               Delete
                             </button>
                           </template>
                         </template>
                       </div>
                     </div>
                   </div>
                   
                 </div>
               </td>
             </tr>
             <template v-if="!isCollapsed(master.id)">
               <tr v-for="(sub, index) in subsByParent.get(master.id) || []" :key="sub.id" class="sub-row bg-[#E8E8E8] dark:bg-[#171717] border-t border-gray-300/30 dark:border-gray-600/30" :class="[{ 'last-sub': index === (subsByParent.get(master.id) || []).length - 1 }, { 'menu-active': activeCategoryMenu === sub.id }]">
                 <td class="px-4 max-[1514px]:px-2 py-2 font-montserrat pl-12 max-[1514px]:pl-6">
                  <template v-if="editingNameId === sub.id">
                    <input class="px-2 py-1 w-48 rounded bg-white dark:bg-zinc-700 text-gray-900 dark:text-gray-100 text-sm" v-model="nameDraft" @keydown.enter.prevent="commitRename(sub.id)" @keydown.esc.prevent="cancelRename()" @click.stop :ref="setEditRef" />
                  </template>
                  <template v-else>
                    <div class="flex items-center gap-1.5">
                      <button
                        class="text-left text-[0.83rem] font-semibold opacity-70 text-gray-700 dark:text-gray-300 hover:opacity-100 transition-opacity"
                        @click="goToTransactionsForCategory(sub.id)"
                      >
                        {{ sub.name }}
                      </button>
                      <div v-if="getCategoryTooltip(sub)" class="relative group" @click.stop="toggleTooltip(sub.id)">
                        <svg class="w-3.5 h-3.5 text-gray-400 dark:text-gray-500 cursor-help" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                        </svg>
                        <div class="absolute left-0 bottom-full mb-1 z-[70] w-56 p-2 rounded bg-gray-900 dark:bg-zinc-800 text-white text-xs shadow-lg transition-opacity pointer-events-none whitespace-normal" :class="activeTooltipId === sub.id ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'">
                          {{ getCategoryTooltip(sub) }}
                        </div>
                      </div>
                    </div>
                  </template>
                </td>
                 <td class="px-4 max-[1514px]:px-2 py-2">
                   <div class="flex justify-end">
                     <input type="number" min="0" step="0.01" class="rounded border-none px-2 py-1 w-28 max-[1168px]:w-20 text-right no-spinners bg-white dark:bg-zinc-700 text-[0.83rem] font-semibold opacity-70 text-gray-700 dark:text-gray-300 font-montserrat"
                            :value="draftDisplayValue(sub.id)"
                            @focus="onBudgetFocus(sub.id, $event)"
                            @input="onDraftInput(sub.id, $event)"
                            @keydown.enter.prevent="onBudgetEnter(sub.id, $event)"
                            @blur="onBudgetBlur(sub.id)" />
                   </div>
                 </td>
                 <td class="px-4 max-[1514px]:px-2 max-[1214px]:px-0 max-[1214px]:pr-0 py-2 text-right font-montserrat text-[0.83rem] font-semibold opacity-70 text-gray-700 dark:text-gray-300">{{ fmt(priorForCategory(sub.id)) }}</td>
                 <td class="px-4 max-[1514px]:px-2 max-[1214px]:px-0 py-2 text-right font-montserrat text-[0.83rem] max-[1070px]:text-[0.75rem] font-semibold opacity-70 text-gray-700 dark:text-gray-300">{{ fmt(spentForCategory(sub.id)) }}</td>
                 <td class="px-4 max-[1514px]:px-2 max-[1214px]:px-0 max-[1214px]:pl-0 py-2 text-right font-montserrat text-[0.83rem] max-[1070px]:text-[0.75rem] font-semibold opacity-70" :class="{ 'text-loss': effectiveBalanceFor(sub.id) < 0, 'text-gray-700 dark:text-gray-300': effectiveBalanceFor(sub.id) >= 0 }">{{ fmt(effectiveBalanceFor(sub.id)) }}</td>
                 <td class="pl-32 max-[1619px]:pl-8 max-[1514px]:pl-4 pr-4 max-[1514px]:pr-2 py-2 relative">
                   <div class="flex items-center gap-2">
                     <div class="h-1.5 w-48 min-[1920px]:w-72 min-[2560px]:w-96 min-[3440px]:w-[576px] max-[1349px]:w-32 max-[1168px]:w-24 rounded-full overflow-hidden" :class="barTrackClass(sub.id)">
                       <div class="h-1.5 rounded-full" :class="barClass(sub.id)" :style="{ width: barWidth(sub.id) }"></div>
                     </div>
                     <div class="text-xs font-montserrat text-gray-600 dark:text-gray-400">{{ percentLabel(sub.id) }}</div>
                     
                     <!-- Edit mode buttons (when renaming) -->
                     <template v-if="editingNameId === sub.id">
                       <button class="text-xs font-montserrat text-blue-600 dark:text-blue-400 underline hover:no-underline ml-auto" @click.stop="commitRename(sub.id)">Save</button>
                       <button class="text-xs font-montserrat text-gray-500 dark:text-gray-400 underline hover:no-underline" @click.stop="cancelRename()">Cancel</button>
                     </template>
                     
                     <!-- Three-dot menu (only show when not editing THIS category and not in sort mode) -->
                     <div v-if="editingNameId !== sub.id && !sortMode" class="relative ml-auto">
                       <button 
                         @click.stop="toggleCategoryMenu(sub.id)"
                         class="p-1 rounded-full hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors"
                         :class="{ 'bg-gray-200 dark:bg-gray-700': activeCategoryMenu === sub.id }"
                       >
                         <svg class="w-3.5 h-3.5 text-gray-600 dark:text-gray-400" fill="currentColor" viewBox="0 0 20 20">
                           <path d="M10 6a2 2 0 110-4 2 2 0 010 4zM10 12a2 2 0 110-4 2 2 0 010 4zM10 18a2 2 0 110-4 2 2 0 010 4z"/>
                         </svg>
                       </button>

                       <!-- Actions Menu -->
                       <div v-if="activeCategoryMenu === sub.id" 
                            class="absolute right-0 mt-2 w-40 bg-white dark:bg-gray-800 rounded-lg shadow-lg border border-gray-200 dark:border-gray-700 z-50"
                            @click.stop>
                         <div class="py-1">
                           <button 
                             v-if="!isProtectedSub(sub)"
                             @click="startRename(sub); activeCategoryMenu = null"
                             class="block w-full text-left px-4 py-2 text-xs font-montserrat text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700"
                           >
                             Rename
                           </button>
                           <template v-if="isCurrentMonthSelected && !isProtectedSub(sub)">
                             <hr v-if="!isProtectedSub(sub)" class="my-1 border-gray-200 dark:border-gray-700">
                             <template v-if="isArchived(sub) && isCurrentMonthArchive(sub)">
                               <button 
                                 @click="unarchiveCategory(sub.id); activeCategoryMenu = null"
                                 class="block w-full text-left px-4 py-2 text-xs font-montserrat text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700"
                               >
                                 Unarchive
                               </button>
                             </template>
                             <template v-else>
                               <template v-if="canDelete(sub.id)">
                                 <button 
                                   @click="removeCategory(sub); activeCategoryMenu = null"
                                   class="block w-full text-left px-4 py-2 text-xs font-montserrat text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20"
                                 >
                                   Delete
                                 </button>
                               </template>
                               <template v-else>
                                 <button 
                                   @click="archive(sub); activeCategoryMenu = null"
                                   class="block w-full text-left px-4 py-2 text-xs font-montserrat text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20"
                                 >
                                   Archive
                                 </button>
                               </template>
                             </template>
                           </template>
                           <template v-if="isArchived(sub) && isBeforeArchiveMonth(sub)">
                             <button 
                               @click="jumpToArchivedMonth(sub); activeCategoryMenu = null"
                               class="block w-full text-left px-4 py-2 text-xs font-montserrat text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700"
                             >
                               {{ archivedLabel(sub) }}
                             </button>
                           </template>
                         </div>
                       </div>
                     </div>
                     
                   </div>
                 </td>
               </tr>
             </template>
            <!-- Spacing between master groups -->
            <tr class="spacer-row"><td colspan="6" class="h-3"></td></tr>
          </template>
        </tbody>

        <!-- Sort mode: native drag and drop -->
         <tbody v-else class="budget-tbody">
           <template v-for="master in mastersDraggable" :key="master.id">
             <!-- Master category row -->
             <tr 
               class="master-row bg-[#E8E8E8] dark:bg-[#171717] cursor-pointer" 
               draggable="true"
               @click="toggleMasterCollapse(master.id)"
               @dragstart="onMasterDragStart($event, master)"
               @dragover="onMasterDragOver($event, master)"
               @drop="onMasterDrop($event, master)"
               @dragend="onDragEnd"
               :class="[isCollapsed(master.id) ? 'master-collapsed' : 'master-expanded', { 'dragging-master': draggedMaster?.id === master.id }, { 'menu-active': activeCategoryMenu === master.id }]"
             >
               <td class="px-4 max-[1514px]:px-2 py-3 font-montserrat">
                 <div class="flex items-center gap-2">
                   <span class="master-drag-handle cursor-grab text-blue-600 dark:text-blue-400" @click.stop>≡</span>
                   <svg :class="['w-4 h-4 transition-transform text-gray-700 dark:text-gray-300', isCollapsed(master.id) ? '' : 'rotate-90']" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                     <path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7"/>
                   </svg>
                   <template v-if="editingNameId === master.id">
                     <input class="px-2 py-1 w-48 flex-shrink-0 rounded bg-white dark:bg-zinc-700 text-gray-900 dark:text-gray-100 text-sm" v-model="nameDraft" @keydown.enter.prevent="commitRename(master.id)" @keydown.esc.prevent="cancelRename()" @click.stop :ref="setEditRef" />
                   </template>
                   <template v-else>
                     <button v-if="!isProtectedMaster(master)" @click.stop="goToTransactionsForMaster(master.id)" class="text-left cursor-pointer hover:underline text-[0.83rem] font-semibold text-gray-700 dark:text-gray-300">{{ master.name }}</button>
                     <button v-else @click.stop="goToTransactionsForMaster(master.id)" class="text-left cursor-pointer hover:underline text-[0.83rem] font-semibold text-gray-700 dark:text-gray-300">{{ master.name }}</button>
                   </template>
                 </div>
               </td>
               <td class="px-4 max-[1514px]:px-2 py-3 text-right font-montserrat text-[0.83rem] font-semibold opacity-90 text-gray-700 dark:text-gray-300">{{ fmt(groupBudget(master.id)) }}</td>
               <td class="px-4 max-[1514px]:px-2 py-3 text-right font-montserrat text-[0.83rem] font-semibold opacity-90 text-gray-700 dark:text-gray-300">{{ fmt(groupSubtotal(master.id).prior) }}</td>
               <td class="px-4 max-[1514px]:px-2 py-3 text-right font-montserrat text-[0.83rem] font-semibold opacity-90 text-gray-700 dark:text-gray-300">{{ fmt(groupSubtotal(master.id).spent) }}</td>
               <td class="px-4 max-[1514px]:px-2 py-3 text-right font-montserrat text-[0.83rem] font-semibold opacity-90" :class="{ 'text-loss': groupBalanceEff(master.id) < 0, 'text-gray-700 dark:text-gray-300': groupBalanceEff(master.id) >= 0 }">{{ fmt(groupBalanceEff(master.id)) }}</td>
               <td class="pl-32 max-[1619px]:pl-8 max-[1514px]:pl-4 pr-4 max-[1514px]:pr-2 py-3">
                 <div class="flex items-center gap-2">
                   <div class="h-2 w-48 min-[1920px]:w-72 min-[2560px]:w-96 min-[3440px]:w-[576px] max-[1349px]:w-32 max-[1168px]:w-24 rounded-full overflow-hidden" :class="groupTrackClass(master.id)">
                     <div class="h-2 rounded-full" :class="groupBarClass(master.id)" :style="{ width: groupBarWidth(master.id) }"></div>
                   </div>
                   <div class="text-xs font-montserrat text-gray-600 dark:text-gray-400">{{ groupPercentLabel(master.id) }}</div>
                   
                   <!-- Edit mode buttons (when renaming) -->
                   <template v-if="editingNameId === master.id">
                     <button class="text-xs font-montserrat text-blue-600 dark:text-blue-400 underline hover:no-underline ml-auto" @click.stop="commitRename(master.id)">Save</button>
                     <button class="text-xs font-montserrat text-gray-500 dark:text-gray-400 underline hover:no-underline" @click.stop="cancelRename()">Cancel</button>
                   </template>
                 </div>
               </td>
             </tr>
             <!-- Subcategories for this master -->
             <template v-if="!isCollapsed(master.id)">
               <tr 
                 v-for="(sub, index) in subsDraggable[master.id] || []" 
                 :key="sub.id" 
                 class="sub-row bg-[#E8E8E8] dark:bg-[#171717] border-t border-gray-300/30 dark:border-gray-600/30"
                 draggable="true"
                 @dragstart="onSubDragStart($event, sub, master.id)"
                 @dragover="onSubDragOver($event, sub, master.id)"
                 @drop="onSubDrop($event, sub, master.id)"
                 @dragend="onDragEnd"
                 :class="[{ 'dragging-sub': draggedSub?.id === sub.id }, { 'last-sub': index === (subsDraggable[master.id] || []).length - 1 }, { 'menu-active': activeCategoryMenu === sub.id }]"
               >
                 <td class="px-4 max-[1514px]:px-2 py-2 font-montserrat pl-12 max-[1514px]:pl-6">
                   <div class="flex items-center gap-2">
                     <span class="sub-drag-handle cursor-grab text-gray-600 dark:text-gray-400">≡</span>
                       <template v-if="editingNameId === sub.id">
                         <input class="px-2 py-1 w-48 flex-shrink-0 rounded bg-white dark:bg-zinc-700 text-gray-900 dark:text-gray-100 text-sm" v-model="nameDraft" @keydown.enter.prevent="commitRename(sub.id)" @keydown.esc.prevent="cancelRename()" @click.stop :ref="setEditRef" />
                       </template>
                     <template v-else>
                       <span class="text-[0.83rem] font-semibold opacity-70 text-gray-700 dark:text-gray-300">{{ sub.name }}</span>
                     </template>
                   </div>
                 </td>
                 <td class="px-4 max-[1514px]:px-2 py-2">
                   <div class="flex justify-end">
                     <input type="number" min="0" step="0.01" class="rounded border-none px-2 py-1 w-28 max-[1168px]:w-20 text-right no-spinners bg-white dark:bg-zinc-700 text-[0.83rem] font-semibold opacity-70 text-gray-700 dark:text-gray-300 font-montserrat"
                            :value="draftDisplayValue(sub.id)"
                            @focus="onBudgetFocus(sub.id, $event)"
                            @input="onDraftInput(sub.id, $event)"
                            @keydown.enter.prevent="onBudgetEnter(sub.id, $event)"
                            @blur="onBudgetBlur(sub.id)" />
                   </div>
                 </td>
                 <td class="px-4 max-[1514px]:px-2 max-[1214px]:px-0 max-[1214px]:pr-0 py-2 text-right font-montserrat text-[0.83rem] font-semibold opacity-70 text-gray-700 dark:text-gray-300">{{ fmt(priorForCategory(sub.id)) }}</td>
                 <td class="px-4 max-[1514px]:px-2 max-[1214px]:px-0 py-2 text-right font-montserrat text-[0.83rem] max-[1070px]:text-[0.75rem] font-semibold opacity-70 text-gray-700 dark:text-gray-300">{{ fmt(spentForCategory(sub.id)) }}</td>
                 <td class="px-4 max-[1514px]:px-2 max-[1214px]:px-0 max-[1214px]:pl-0 py-2 text-right font-montserrat text-[0.83rem] max-[1070px]:text-[0.75rem] font-semibold opacity-70" :class="{ 'text-loss': effectiveBalanceFor(sub.id) < 0, 'text-gray-700 dark:text-gray-300': effectiveBalanceFor(sub.id) >= 0 }">{{ fmt(effectiveBalanceFor(sub.id)) }}</td>
                 <td class="pl-32 max-[1619px]:pl-8 max-[1514px]:pl-4 pr-4 max-[1514px]:pr-2 py-2">
                   <div class="flex items-center gap-2">
                     <div class="h-1.5 w-48 min-[1920px]:w-72 min-[2560px]:w-96 min-[3440px]:w-[576px] max-[1349px]:w-32 max-[1168px]:w-24 rounded-full overflow-hidden" :class="barTrackClass(sub.id)">
                       <div class="h-1.5 rounded-full" :class="barClass(sub.id)" :style="{ width: barWidth(sub.id) }"></div>
                     </div>
                     <div class="text-xs font-montserrat text-gray-600 dark:text-gray-400">{{ percentLabel(sub.id) }}</div>
                     
                     <!-- Edit mode buttons (when renaming) -->
                     <template v-if="editingNameId === sub.id">
                       <button class="text-xs font-montserrat text-blue-600 dark:text-blue-400 underline hover:no-underline ml-auto" @click.stop="commitRename(sub.id)">Save</button>
                       <button class="text-xs font-montserrat text-gray-500 dark:text-gray-400 underline hover:no-underline" @click.stop="cancelRename()">Cancel</button>
                     </template>
                     
                     <!-- Archived category link (not in sort mode) -->
                     <template v-else-if="isArchived(sub) && isBeforeArchiveMonth(sub)">
                       <button class="text-xs font-montserrat text-gray-500 dark:text-gray-400 underline hover:no-underline ml-auto" @click="jumpToArchivedMonth(sub)">({{ archivedLabel(sub) }})</button>
                     </template>
                   </div>
                 </td>
               </tr>
             </template>
            <!-- Spacing between master groups -->
            <tr class="spacer-row"><td colspan="6" class="h-3"></td></tr>
          </template>
        </tbody>
       <tfoot>
         <tr class="spacer-row"><td colspan="6" class="h-4"></td></tr>
         <tr class="bg-[#E8E8E8] dark:bg-[#171717] max-[689px]:hidden">
           <td class="px-4 py-3 rounded-l-lg rounded-r-lg" colspan="6">
             <div class="flex items-center justify-center gap-6 min-[1700px]:gap-[50px] max-[1070px]:gap-4 font-montserrat text-[0.83rem] max-[1070px]:text-[0.75rem]">
               <div class="text-right whitespace-nowrap">
                 <span class="text-gray-500 dark:text-gray-400">Total Budget</span>
                 <span class="ml-2 font-semibold opacity-90 text-gray-700 dark:text-gray-300">{{ fmt(budgetCap) }}</span>
               </div>
               <div class="text-right whitespace-nowrap">
                 <span class="text-gray-500 dark:text-gray-400">Spent</span>
                 <span class="ml-2 font-semibold opacity-90 text-gray-700 dark:text-gray-300">{{ fmt(totalSpentAll) }}</span>
               </div>
               <div class="text-right whitespace-nowrap">
                 <span class="text-gray-500 dark:text-gray-400">Remaining</span>
                 <span class="ml-2 font-semibold opacity-90" :class="{ 'text-loss': totalBalanceAll < 0, 'text-gray-700 dark:text-gray-300': totalBalanceAll >= 0 }">{{ fmt(totalBalanceAll) }}</span>
               </div>
             </div>
           </td>
         </tr>
         <!-- Mobile footer row below 690px -->
         <tr class="bg-[#E8E8E8] dark:bg-[#171717] hidden max-[689px]:table-row">
           <td colspan="6" class="px-4 py-3 rounded-lg">
             <div class="flex items-center justify-center gap-6 font-montserrat text-[0.75rem]">
               <div class="text-center whitespace-nowrap max-[419px]:hidden">
                 <span class="text-gray-500 dark:text-gray-400">Total Budget</span>
                 <span class="ml-2 font-semibold opacity-90 text-gray-700 dark:text-gray-300">{{ fmt(budgetCap) }}</span>
               </div>
               <div class="text-center">
                 <span class="text-gray-500 dark:text-gray-400">Spent</span>
                 <span class="ml-2 font-semibold opacity-90 text-gray-700 dark:text-gray-300">{{ fmt(totalSpentAll) }}</span>
               </div>
               <div class="text-center">
                 <span class="text-gray-500 dark:text-gray-400">Remaining</span>
                 <span class="ml-2 font-semibold opacity-90" :class="{ 'text-loss': totalBalanceAll < 0, 'text-gray-700 dark:text-gray-300': totalBalanceAll >= 0 }">{{ fmt(totalBalanceAll) }}</span>
               </div>
             </div>
           </td>
         </tr>
       </tfoot>
      </table>
    </div>

    <!-- Loading State -->
    <div v-if="loading" class="card p-8 mt-6">
      <div class="loading-shimmer w-full h-32 rounded-lg mb-4"></div>
      <p class="text-center text-gray-500 dark:text-gray-400 font-montserrat">Loading budget data...</p>
    </div>

    <!-- Error State -->
    <div v-if="error" class="card p-8 mt-6">
      <div class="text-center">
        <p class="text-lg font-semibold font-montserrat text-loss mb-2">Unable to load budget</p>
        <p class="text-sm font-montserrat text-gray-500 dark:text-gray-400">{{ error }}</p>
      </div>
    </div>

    <!-- Add Category -->
    <BudgetCategoryModal :open="openModal" :masters="mastersWithChildren" @close="openModal = false" @saved="refresh" />
    
    <!-- Rename Category Modal (for mobile < 800px) -->
    <div v-if="renameModalOpen" class="fixed inset-0 flex items-center justify-center bg-[#E9E9E9]/80 dark:bg-[#121212]/80 backdrop-blur-sm z-[100] p-4" @click.self="cancelRenameModal">
      <div class="bg-[#ECECEC] dark:bg-[#1B1B1B] rounded-[15px] shadow-[2px_4px_25px_0px_rgba(0,0,0,0.12)] dark:shadow-[2px_4px_30px_0px_rgba(0,0,0,0.09)] w-full max-w-md border-0" @click.stop>
        <!-- Header -->
        <div class="flex justify-between items-center px-8 pt-8 pb-4 border-0">
          <h2 class="text-xl font-montserrat font-semibold text-black dark:text-white border-0">
            Rename Category
          </h2>
          <button
            @click="cancelRenameModal"
            class="text-black/60 dark:text-white/60 hover:text-black dark:hover:text-white text-2xl font-bold leading-none border-0 transition-colors"
          >
            ×
          </button>
        </div>

        <!-- Content -->
        <div class="px-8 pb-6 border-0">
          <label class="block text-sm font-montserrat font-medium text-black/80 dark:text-white/80 mb-2 border-0">
            Category Name
          </label>
          <input 
            v-model="nameDraft"
            type="text"
            placeholder="Category name"
            class="input w-full h-10 text-sm placeholder:text-black/50 dark:placeholder:text-white/50 font-montserrat font-medium border-0 bg-[#F9F9F9] dark:bg-[#111111]"
            @keydown.enter="commitRenameModal"
            @keydown.esc="cancelRenameModal"
          />
        </div>

        <!-- Footer -->
        <div class="flex justify-end gap-3 px-8 pb-8 border-0">
          <button 
            type="button"
            class="px-5 py-2.5 text-sm font-montserrat font-semibold rounded-lg transition-all border-0 bg-[#F9F9F9] dark:bg-[#111111] text-black/70 dark:text-white/70 hover:ring-1 hover:ring-black/15 dark:hover:ring-white/30"
            @click="cancelRenameModal"
          >
            Cancel
          </button>
          <button 
            type="button"
            class="px-5 py-2.5 text-sm font-montserrat font-semibold rounded-lg transition-all border-0 bg-blue-600 dark:bg-blue-500 text-white hover:bg-blue-700 dark:hover:bg-blue-600"
            @click="commitRenameModal"
          >
            Save
          </button>
        </div>
      </div>
    </div>

    <!-- Sort panel removed to avoid duplicate rendering -->
  </div>
  
</template>

<script setup lang="ts">
import { computed, ref, onMounted, onUnmounted, watch, nextTick, type ComponentPublicInstance } from 'vue'
import { useRouter } from 'vue-router'
import { storeToRefs } from 'pinia'
import { useBudgetStore } from '@/stores/budget'
import { useAccounts } from '@/composables/useAccounts'
import { supabase } from '@/supabase/client'
import BudgetCategoryModal from '@/components/BudgetCategoryModal.vue'
import { useConfirm } from '@/composables/useConfirm'
import { useToastStore } from '@/stores/toast'

const store = useBudgetStore()
const { selectedMonth, masters, subsByParent, categories, loading, error } = storeToRefs(store)
const { budgetForCategory, priorForCategory, spentForCategory, groupSubtotal, prevMonth, nextMonth, fetchLedger, isCollapsed, toggleMasterCollapse, reorderSubs, deleteCategoryIfUnused, renameCategory, unarchiveCategory } = store
// expose master delete helper via store
const deleteMasterIfNoSubTransactionsEver = store.deleteMasterIfNoSubTransactionsEver

// Enrich masters with their children for the modal (needed for duplicate checking)
const mastersWithChildren = computed(() => {
  return masters.value.map(master => ({
    ...master,
    children: subsByParent.value.get(master.id) || []
  }))
})

const accountsComposable = useAccounts()
const fmt = (n: number) => accountsComposable.formatCurrency(n)
const router = useRouter()
const { confirm } = useConfirm()
const toast = useToastStore()

const goToTransactionsForCategory = (categoryId: string) => {
  router.push({ name: 'transactions', query: { categoryId } })
}

const goToTransactionsForMaster = (masterId: string) => {
  const subs = subsByParent.value.get(masterId) || []
  if (subs.length === 0) return // Don't navigate if no subcategories
  
  const categoryIds = subs.map((sub: any) => sub.id).join(',')
  router.push({ name: 'transactions', query: { categoryIds } })
}

const refresh = async () => { await fetchLedger() }
const sortMode = ref(false)
const openModal = ref(false)
const budgetTableContainer = ref<HTMLElement | null>(null)

// Click outside handler to exit sort mode
const handleClickOutsideTable = (e: MouseEvent) => {
  if (!sortMode.value) return
  if (budgetTableContainer.value && !budgetTableContainer.value.contains(e.target as Node)) {
    sortMode.value = false
  }
}

// Watch sortMode to add/remove click listener
watch(sortMode, (isActive) => {
  if (isActive) {
    // Add listener on next tick to avoid immediate trigger
    setTimeout(() => {
      document.addEventListener('click', handleClickOutsideTable)
    }, 0)
  } else {
    document.removeEventListener('click', handleClickOutsideTable)
  }
})
// Local clone arrays for sort mode
const mastersDraggable = ref<any[]>([])
const subsDraggable = ref<Record<string, any[]>>({})

// Smooth color gradient for progress bars
const getGradientColor = (percentage: number): string => {
  // Clamp percentage to reasonable range
  const pct = Math.max(0, Math.min(120, percentage))
  
  // Define color stops in RGB
  const green = { r: 34, g: 197, b: 94 }    // #22c55e (green-500)
  const yellow = { r: 250, g: 204, b: 21 }  // #facc15 (yellow-400)
  const red = { r: 239, g: 68, b: 68 }      // #ef4444 (red-500)
  
  let r: number, g: number, b: number
  
  if (pct < 85) {
    // 0-85%: Gradually transition from green to yellow
    const ratio = pct / 85
    r = Math.round(green.r + (yellow.r - green.r) * ratio)
    g = Math.round(green.g + (yellow.g - green.g) * ratio)
    b = Math.round(green.b + (yellow.b - green.b) * ratio)
  } else {
    // 85-100%+: Transition from yellow to red
    const ratio = Math.min(1, (pct - 85) / 15)  // 15 = (100 - 85)
    r = Math.round(yellow.r + (red.r - yellow.r) * ratio)
    g = Math.round(yellow.g + (red.g - yellow.g) * ratio)
    b = Math.round(yellow.b + (red.b - yellow.b) * ratio)
  }
  
  return `rgb(${r}, ${g}, ${b})`
}

// Menu state for three-dot menus
const activeCategoryMenu = ref<string | null>(null)
const toggleCategoryMenu = (categoryId: string) => {
  activeCategoryMenu.value = activeCategoryMenu.value === categoryId ? null : categoryId
}

// Edit mode ref tracking
const editRef = ref<HTMLElement | null>(null)
const setEditRef = (el: Element | ComponentPublicInstance | null) => {
  editRef.value = el as HTMLElement | null
}

// Earliest allowed month is the month of the first transaction; cannot navigate before it
const firstAllowedMonth = ref<Date | null>(null)
const canGoPrev = computed(() => {
  if (!firstAllowedMonth.value) return true
  const s = selectedMonth.value
  const f = firstAllowedMonth.value
  const sKey = new Date(s.getFullYear(), s.getMonth(), 1).getTime()
  const fKey = new Date(f.getFullYear(), f.getMonth(), 1).getTime()
  return sKey > fKey
})
const onPrevMonth = () => { if (canGoPrev.value) prevMonth() }

const fetchFirstTransactionMonth = async () => {
  try {
    const { data, error: err } = await supabase
      .from('transactions')
      .select('date')
      .order('date', { ascending: true })
      .limit(1)
    if (err) throw err
    if (data && data.length > 0) {
      const d = new Date((data as any)[0].date)
      firstAllowedMonth.value = new Date(d.getFullYear(), d.getMonth(), 1)
    } else {
      firstAllowedMonth.value = null
    }
  } catch {
    firstAllowedMonth.value = null
  }
}

// Whether the selected month is the current calendar month
const isCurrentMonthSelected = computed(() => {
  const now = new Date()
  const s = selectedMonth.value
  return s && now.getFullYear() === s.getFullYear() && now.getMonth() === s.getMonth()
})
// Note: future months use the same committed-balance logic

watch(sortMode, (on) => {
  if (on) {
    mastersDraggable.value = [...(masters.value || [])]
    const map: Record<string, any[]> = {}
    ;(masters.value || []).forEach((m: any) => {
      const subs = subsByParent.value.get(m.id) || []
      map[m.id] = [...subs]
    })
    subsDraggable.value = map
  }
}, { immediate: true })

// When switching months: clear local drafts and reload data
// Note: Budget prefill is now handled automatically by the store (autoPrefillMonth)
watch(selectedMonth, async () => {
  budgetDrafts.value = {}
  // Load ledger for the new month (store auto-prefills entries from last month's spent)
  await fetchLedger()
  // Populate header from cache immediately if present
  try {
    const cached = store.getNetIncomeForMonth?.(selectedMonth.value)
    if (cached) {
      totalInflows.value = cached.inflows || 0
      totalOutflows.value = cached.outflows || 0
    }
  } catch {}
  // Refresh in background for the newly selected month
  void fetchNetIncome()
})

// Edits draft state for budget inputs
const budgetDrafts = ref<Record<string, number | undefined>>({})
const editingBudgetId = ref<string | null>(null)
const editingDisplayValue = ref<string>('')

const draftFor = (categoryId: string) => {
  const d = budgetDrafts.value[categoryId]
  return d !== undefined ? d : budgetForCategory(categoryId)
}

// Helper to format input display values
const draftDisplayValue = (categoryId: string) => {
  // If editing this field, return whatever the user has typed
  if (editingBudgetId.value === categoryId) {
    return editingDisplayValue.value
  }
  // Otherwise, show formatted value with 2 decimal places
  const value = draftFor(categoryId)
  return Number(value || 0).toFixed(2)
}
const onBudgetFocus = (categoryId: string, event?: Event) => {
  editingBudgetId.value = categoryId
  // Preserve the current formatted display as the initial editing value
  const value = draftFor(categoryId)
  editingDisplayValue.value = Number(value || 0).toFixed(2)
  
  // Auto-select text on mobile/tablet for better UX
  // Desktop users can click to position cursor, mobile users typically want to replace
  if (event) {
    const input = event.target as HTMLInputElement
    // Use nextTick to ensure the value is rendered before selecting
    nextTick(() => {
      // Detect touch device (mobile/tablet)
      const isTouchDevice = 'ontouchstart' in window || navigator.maxTouchPoints > 0
      if (isTouchDevice && input) {
        input.select()
        
        // Scroll the input into view to prevent keyboard from covering it
        // Small delay to account for keyboard animation
        setTimeout(() => {
          input.scrollIntoView({
            behavior: 'smooth',
            block: 'center', // Center in viewport for best visibility
            inline: 'nearest'
          })
        }, 300) // 300ms delay allows keyboard to start animating
      }
    })
  }
}

const onDraftInput = (categoryId: string, e: Event) => {
  // Store exactly what the user typed for display
  editingDisplayValue.value = (e.target as HTMLInputElement).value
  // Also store the numeric value for calculations
  const v = Number(editingDisplayValue.value)
  budgetDrafts.value[categoryId] = isFinite(v) && v >= 0 ? v : 0
}

const onBudgetEnter = async (categoryId: string, e: KeyboardEvent) => {
  // Explicitly save and unfocus
  const target = e.target as HTMLInputElement | null

  // Clear editing state
  editingBudgetId.value = null
  editingDisplayValue.value = ''

  // Save if value changed
  const current = budgetForCategory(categoryId)
  const draft = draftFor(categoryId)
  if (draft !== current) {
    await store.upsertBudget(categoryId, Number(Number(draft).toFixed(2)))
    // Clear draft so the input rebinds to the fresh store value
    delete budgetDrafts.value[categoryId]
    // Note: No fetchLedger() needed - upsertBudget updates entries.value optimistically,
    // and computed properties (effectiveBalanceFor, groupBudget, etc.) auto-recalculate.
    // Spent/prior values don't change when editing a budget.
  }

  // Unfocus the input
  target?.blur()
}

const onBudgetBlur = async (categoryId: string) => {
  // Clear editing state
  editingBudgetId.value = null
  editingDisplayValue.value = ''

  const current = budgetForCategory(categoryId)
  const draft = draftFor(categoryId)
  if (draft !== current) {
    await store.upsertBudget(categoryId, Number(Number(draft).toFixed(2)))
    // Clear draft so the input rebinds to the fresh store value
    delete budgetDrafts.value[categoryId]
    // Note: No fetchLedger() needed - upsertBudget updates entries.value optimistically,
    // and computed properties (effectiveBalanceFor, groupBudget, etc.) auto-recalculate.
    // Spent/prior values don't change when editing a budget.
  }
}

// Helpers that consider local drafts for immediate UI feedback
const effectiveBudgetFor = (categoryId: string) => draftFor(categoryId)
const effectiveBalanceFor = (categoryId: string) => {
  const b = effectiveBudgetFor(categoryId)
  const p = priorForCategory(categoryId)
  const s = spentForCategory(categoryId)
  const balance = b + p - s
  // Normalize negative zero and tiny negative values to prevent -€0.00 display and red coloring
  return Math.abs(balance) < 0.005 ? 0 : balance
}
const groupBudget = (parentId: string) => {
  const subs = subsByParent.value.get(parentId) || []
  return subs.reduce((sum: number, s: any) => sum + effectiveBudgetFor(s.id), 0)
}
const groupBalanceEff = (parentId: string) => {
  const subs = subsByParent.value.get(parentId) || []
  return subs.reduce((sum: number, s: any) => sum + effectiveBalanceFor(s.id), 0)
}

// ----- Header KPI calculations -----
// All visible sub-categories (for current month)
const allSubs = computed(() => {
  const list: any[] = []
  ;(masters.value || []).forEach((m: any) => {
    ;(subsByParent.value.get(m.id) || []).forEach((s: any) => list.push(s))
  })
  return list
})

// Totals across all visible subs
const totalBudgeted = computed(() => allSubs.value.reduce((sum, s: any) => sum + (effectiveBudgetFor(s.id) || 0), 0))
const totalPrior = computed(() => allSubs.value.reduce((sum, s: any) => sum + (priorForCategory(s.id) || 0), 0))
const totalSpent = computed(() => allSubs.value.reduce((sum, s: any) => sum + (spentForCategory(s.id) || 0), 0))

// Liquid funds (on-budget balances) from accounts store
const liquidFunds = computed(() => (accountsComposable.onBudgetTotal?.value || 0))

// Left to budget: on-budget liquid funds minus remaining positive balances for selected month
const committedBalances = computed(() => {
  return (allSubs.value || []).reduce((sum: number, s: any) => {
    const remaining = effectiveBalanceFor(s.id)
    return sum + (remaining > 0 ? remaining : 0)
  }, 0)
})
const leftToBudget = computed(() => {
  const base = (liquidFunds.value || 0) - (committedBalances.value || 0)
  return Number(base.toFixed(2))
})

// Budgeted percentage of liquid funds (based on remaining balances)
const budgetedPercent = computed(() => {
  const lf = liquidFunds.value || 0
  const committed = committedBalances.value || 0
  if (lf <= 0) return committed > 0 ? 100 : 0
  return Math.max(0, Math.min(100, Math.floor((committed / lf) * 100)))
})
const budgetedPercentLabel = computed(() => `${budgetedPercent.value}%`)
const budgetedBarWidth = computed(() => `${Math.min(100, budgetedPercent.value)}%`)
const budgetedBarColor = computed(() => getGradientColor(budgetedPercent.value))

// Left to spend and progress
const budgetCap = computed(() => Math.max(0, Number(((totalBudgeted.value || 0) + (totalPrior.value || 0)).toFixed(2))))
const leftToSpend = computed(() => Number(((budgetCap.value || 0) - (totalSpent.value || 0)).toFixed(2)))
const spentPercent = computed(() => {
  const cap = budgetCap.value || 0
  const s = totalSpent.value || 0
  if (cap <= 0) return s > 0 ? 100 : 0
  return Math.max(0, Math.min(100, Math.floor((s / cap) * 100)))
})
const spentPercentLabel = computed(() => `${spentPercent.value}%`)
const spentBarWidth = computed(() => `${Math.min(100, spentPercent.value)}%`)
const spentBarColor = computed(() => getGradientColor(spentPercent.value))

// Monthly totals across all categories
const totalSpentAll = computed(() => allSubs.value.reduce((sum, s: any) => sum + (spentForCategory(s.id) || 0), 0))
const totalBalanceAll = computed(() => allSubs.value.reduce((sum, s: any) => sum + effectiveBalanceFor(s.id), 0))

// Net income (inflows/outflows on on-budget accounts only)
const totalInflows = ref(0)
const totalOutflows = ref(0)
const netIncome = computed(() => Number((totalInflows.value - totalOutflows.value).toFixed(2)))
// Populate from cache immediately for first paint
try {
  const cachedInit = store.getNetIncomeForMonth?.()
  if (cachedInit) {
    totalInflows.value = cachedInit.inflows || 0
    totalOutflows.value = cachedInit.outflows || 0
  }
} catch {}

  // // const firstOfMonth = (d: Date) => new Date(d.getFullYear(), d.getMonth(), 1)
  // // const nextMonthDate = (d: Date) => new Date(d.getFullYear(), d.getMonth() + 1, 1)

const fetchNetIncome = async () => {
  try {
    await store.prefetchNetIncome(selectedMonth.value)
    const cached = store.getNetIncomeForMonth?.(selectedMonth.value)
    totalInflows.value = Number((cached?.inflows || 0).toFixed?.(2) ?? (cached?.inflows || 0))
    totalOutflows.value = Number((cached?.outflows || 0).toFixed?.(2) ?? (cached?.outflows || 0))
  } catch (e) {
    totalInflows.value = 0
    totalOutflows.value = 0
  }
}

// Month formatting: large 3-letter month, small year
const monthLabel = computed(() => selectedMonth.value.toLocaleString('en-US', { month: 'short' }))
const yearLabel = computed(() => selectedMonth.value.getFullYear())

// Remaining budget bar helpers (use effective budgets)
const barData = (categoryId: string) => {
  const b = effectiveBudgetFor(categoryId)
  const p = priorForCategory(categoryId)
  const totalAvailable = b + p
  const s = spentForCategory(categoryId)
  if (totalAvailable <= 0) {
    return { pct: s > 0 ? 100 : 0, color: 'red', striped: false }
  }
  const rawPct = (s / totalAvailable) * 100
  let color: 'green' | 'yellow' | 'red'
  if (rawPct < 85) color = 'green'
  else if (rawPct < 100) color = 'yellow'
  else color = 'red'
  const striped = rawPct > 100
  const displayPct = rawPct <= 100 ? rawPct : rawPct - 100
  return { pct: Math.max(0, Math.min(100, displayPct)), color, striped }
}

const barWidth = (categoryId: string) => `${barData(categoryId).pct}%`
const barClass = (categoryId: string) => ({
  'bg-green-500': barData(categoryId).color === 'green',
  'bg-yellow-400': barData(categoryId).color === 'yellow',
  'bg-red-500': barData(categoryId).color === 'red',
  'budget-bar-striped': barData(categoryId).striped
})
const barTrackClass = (categoryId: string) => ({
  'bg-gray-300 dark:bg-gray-700': !barData(categoryId).striped,
  'bg-red-500': barData(categoryId).striped
})
const percentLabel = (categoryId: string) => {
  const b = effectiveBudgetFor(categoryId)
  const p = priorForCategory(categoryId)
  const totalAvailable = b + p
  const s = spentForCategory(categoryId)
  if (totalAvailable <= 0) return s > 0 ? '100%+' : '0%'
  const pct = Math.floor((s / totalAvailable) * 100)
  return pct > 200 ? '200%+' : `${pct}%`
}

// Group bar helpers (for master categories)
const groupBarData = (parentId: string) => {
  const b = groupBudget(parentId)
  const group = groupSubtotal(parentId)
  const totalAvailable = b + group.prior
  const s = group.spent
  if (totalAvailable <= 0) return { pct: s > 0 ? 100 : 0, color: 'red', striped: false }
  const rawPct = (s / totalAvailable) * 100
  let color: 'green' | 'yellow' | 'red'
  if (rawPct < 85) color = 'green'
  else if (rawPct < 100) color = 'yellow'
  else color = 'red'
  const striped = rawPct > 100
  const displayPct = rawPct <= 100 ? rawPct : rawPct - 100
  return { pct: Math.max(0, Math.min(100, displayPct)), color, striped }
}
const groupBarWidth = (parentId: string) => `${groupBarData(parentId).pct}%`
const groupBarClass = (parentId: string) => ({
  'bg-green-500': groupBarData(parentId).color === 'green',
  'bg-yellow-400': groupBarData(parentId).color === 'yellow',
  'bg-red-500': groupBarData(parentId).color === 'red',
  'budget-bar-striped': groupBarData(parentId).striped
})
const groupTrackClass = (parentId: string) => ({
  'bg-gray-300 dark:bg-gray-700': !groupBarData(parentId).striped,
  'bg-red-500': groupBarData(parentId).striped
})
const groupPercentLabel = (parentId: string) => {
  const b = groupBudget(parentId)
  const group = groupSubtotal(parentId)
  const totalAvailable = b + group.prior
  const s = group.spent
  if (totalAvailable <= 0) return s > 0 ? '100%+' : '0%'
  const pct = Math.floor((s / totalAvailable) * 100)
  return pct > 200 ? '200%+' : `${pct}%`
}

// Click outside handler to close menus and save edits
const handleClickOutside = (event: MouseEvent) => {
  // Handle closing the three-dot menu dropdown
  if (activeCategoryMenu.value) {
    const target = event.target as HTMLElement
    if (!target.closest('.relative')) {
      activeCategoryMenu.value = null
    }
  }
  
  // Handle closing tooltips
  if (activeTooltipId.value) {
    const target = event.target as HTMLElement
    if (!target.closest('.relative.group')) {
      activeTooltipId.value = null
    }
  }
  
  // Handle saving edit mode when clicking outside
  if (editingNameId.value !== null && editRef.value) {
    if (!editRef.value.contains(event.target as Node)) {
      commitRename(editingNameId.value)
    }
  }
}

// Initial load (avoid async setup)
onMounted(async () => {
  // Ensure accounts are initialized (which loads user primary currency)
  await accountsComposable.initialize()

  // Only fetch if data is not already fresh from prefetch
  if (!store.isFresh()) {
    await fetchLedger()
  }

  // Show cached net income instantly if available
  try {
    const cached = store.getNetIncomeForMonth?.()
    if (cached) {
      totalInflows.value = cached.inflows || 0
      totalOutflows.value = cached.outflows || 0
    }
  } catch {}
  // Quietly refresh in background to keep values accurate
  void fetchNetIncome()
  await fetchFirstTransactionMonth()
  
  // Add click outside listener for menus
  document.addEventListener('click', handleClickOutside)
  // Listen for transaction changes to refresh net income and budget ledger
  try {
    const bc = new BroadcastChannel('transactions-bc')
    bc.onmessage = async (event: MessageEvent) => {
      const { type, payload } = event.data || {}
      
      // Helper to check if a transaction date affects the selected month
      const transactionAffectsSelectedMonth = (txDate?: string | Date | null): boolean => {
        if (!txDate) return false
        const tx = typeof txDate === 'string' ? new Date(txDate) : txDate
        const selected = selectedMonth.value
        return tx.getFullYear() === selected.getFullYear() && 
               tx.getMonth() === selected.getMonth()
      }
      
      // Check if we need to refresh the ledger based on transaction date
      let shouldRefreshLedger = false
      
      if (type === 'confirm') {
        // New transaction created
        const tx = payload?.transaction
        if (tx?.date) {
          shouldRefreshLedger = transactionAffectsSelectedMonth(tx.date)
        }
      } else if (type === 'update') {
        // Transaction updated (optimistic) - check if transaction is in selected month
        // Get the transaction from store to check its current date
        try {
          const { useTransactionsStore } = await import('@/stores/transactions')
          const txStore = useTransactionsStore()
          const txId = payload?.id
          if (txId) {
            const currentTx = txStore.transactions.find((t: any) => t.id === txId)
            if (currentTx?.date) {
              // Check if current transaction is in selected month
              shouldRefreshLedger = transactionAffectsSelectedMonth(currentTx.date)
              // Also check if the update includes a date change that affects selected month
              if (payload?.updates?.date) {
                shouldRefreshLedger = shouldRefreshLedger || transactionAffectsSelectedMonth(payload.updates.date)
              }
            }
          }
        } catch {
          // If we can't access store, fall through to confirmUpdate handling
        }
      } else if (type === 'confirmUpdate') {
        // Transaction updated (confirmed) - check final date
        // The payload is the full Transaction object (broadcast('confirmUpdate', data))
        // payload is the Transaction directly, not wrapped
        if (payload && typeof payload === 'object') {
          const txDate = (payload as any).date
          if (txDate) {
            shouldRefreshLedger = transactionAffectsSelectedMonth(txDate)
          }
        }
      } else if (type === 'delete') {
        // Transaction deleted (optimistic) - check if it was in the selected month
        // Payload structure: { id, transaction: tx } where tx might be null
        const tx = payload?.transaction
        if (tx && typeof tx === 'object' && tx !== null) {
          const txDate = (tx as any).date
          if (txDate) {
            shouldRefreshLedger = transactionAffectsSelectedMonth(txDate)
          }
        }
      } else if (type === 'confirmDelete') {
        // Transaction deleted (confirmed) - transaction is already removed
        // We rely on the 'delete' message to handle the refresh
      }
      
      // Always refresh net income and first transaction month
      await fetchNetIncome()
      await fetchFirstTransactionMonth()
      
      // Refresh ledger if transaction affects the selected month
      if (shouldRefreshLedger) {
        await fetchLedger()
      } else if (type === 'confirmUpdate') {
        // Fallback: if we couldn't determine from confirmUpdate, 
        // try to get the transaction from store and check again
        try {
          const tx = payload as any
          if (tx?.id) {
            const { useTransactionsStore } = await import('@/stores/transactions')
            const txStore = useTransactionsStore()
            const currentTx = txStore.transactions.find((t: any) => t.id === tx.id)
            if (currentTx?.date && transactionAffectsSelectedMonth(currentTx.date)) {
              await fetchLedger()
            }
          }
        } catch {
          // Ignore errors in fallback
        }
      } else if (type === 'delete' && !shouldRefreshLedger) {
        // Fallback for delete: if we couldn't determine the date, refresh conservatively
        // This ensures the budget updates even if transaction structure is unexpected
        // The budget store also listens to 'delete', but we want immediate view update
        await fetchLedger()
      }
    }
  } catch {}
})

// Native drag and drop state
const draggedMaster = ref<any>(null)
const draggedSub = ref<any>(null)
const draggedSubParent = ref<string | null>(null)

// Drag preview element
const dragPreview = ref<HTMLElement | null>(null)

// Live reordering state
const originalMastersOrder = ref<any[]>([])
const originalSubsOrder = ref<Record<string, any[]>>({})

// Master drag handlers
const onMasterDragStart = (e: DragEvent, master: any) => {
  draggedMaster.value = master
  e.dataTransfer!.effectAllowed = 'move'
  e.dataTransfer!.setData('text/html', 'master')
  
  // Save original order for potential restore
  originalMastersOrder.value = [...mastersDraggable.value]
  originalSubsOrder.value = { ...subsDraggable.value }
  
  // Hide the browser's natural drag ghost
  const emptyImg = new Image()
  emptyImg.src = 'data:image/gif;base64,R0lGODlhAQABAIAAAAUEBAAAACwAAAAAAQABAAACAkQBADs='
  e.dataTransfer!.setDragImage(emptyImg, 0, 0)
  
  // Create floating table-like preview
  createTableLikeDragPreview(master)
  
  // Add mouse tracking
  document.addEventListener('dragover', updateDragPreviewPosition)
}

const createTableLikeDragPreview = (master: any) => {
  // Check if master is collapsed to respect the current state
  const masterIsCollapsed = isCollapsed(master.id)
  const subcategories = masterIsCollapsed ? [] : (subsDraggable.value[master.id] || [])
  
  // Get the original table to match its width and styling
  const originalTable = document.querySelector('table')
  if (!originalTable) return
  
  // Check if dark mode is active
  const isDark = document.documentElement.classList.contains('dark')
  
  // Colors matching current styling
  const rowBg = isDark ? '#171717' : '#E8E8E8'
  const textColor = isDark ? '#d1d5db' : '#374151'
  const subTextColor = isDark ? '#9ca3af' : '#6b7280'
  const trackBg = isDark ? '#374151' : '#d1d5db'
  const overBudgetTrackBg = '#ef4444'
  const dragHandleColor = isDark ? '#60a5fa' : '#3b82f6'
  const subDragHandleColor = isDark ? '#9ca3af' : '#6b7280'
  
  // Create container that looks exactly like table rows
  const container = document.createElement('div')
  Object.assign(container.style, {
    position: 'fixed',
    top: '0px',
    left: '0px',
    backgroundColor: 'transparent',
    borderRadius: '8px',
    boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.15), 0 10px 10px -5px rgba(0, 0, 0, 0.08)',
    fontFamily: 'Montserrat, ui-sans-serif, system-ui, sans-serif',
    fontSize: '13.28px',
    zIndex: '9999',
    pointerEvents: 'none',
    transform: 'translate(-20px, -10px)',
    width: `${originalTable.offsetWidth}px`,
    overflow: 'hidden'
  })
  
  // Master row - styled like the actual table row
  const masterRow = document.createElement('div')
  Object.assign(masterRow.style, {
    display: 'grid',
    gridTemplateColumns: '288px 144px 144px 144px 144px 1fr',
    alignItems: 'center',
    padding: '12px 0',
    backgroundColor: rowBg,
    fontWeight: '600',
    color: textColor,
    borderRadius: masterIsCollapsed ? '8px' : '8px 8px 0 0'
  })
  
  // Create SVG chevron icon for drag preview
  const createChevronSVG = () => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    svg.setAttribute('viewBox', '0 0 24 24')
    svg.setAttribute('fill', 'none')
    svg.setAttribute('stroke', 'currentColor')
    svg.setAttribute('stroke-width', '2')
    Object.assign(svg.style, {
      width: '16px',
      height: '16px',
      display: 'inline-block',
      marginRight: '8px',
      transform: masterIsCollapsed ? '' : 'rotate(90deg)',
      color: textColor
    })
    
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path')
    path.setAttribute('stroke-linecap', 'round')
    path.setAttribute('stroke-linejoin', 'round')
    path.setAttribute('d', 'M9 5l7 7-7 7')
    svg.appendChild(path)
    
    return svg
  }
  
  const masterCells = [
    `<span style="padding: 0 16px;"><span style="color: #3b82f6; margin-right: 8px;">≡</span>${master.name}</span>`,
    `<span style="padding: 0 16px; text-align: right; display: block;">${fmt(groupBudget(master.id))}</span>`,
    `<span style="padding: 0 16px; text-align: right; display: block;">${fmt(groupSubtotal(master.id).prior)}</span>`,
    `<span style="padding: 0 16px; text-align: right; display: block;">${fmt(groupSubtotal(master.id).spent)}</span>`,
    `<span style="padding: 0 16px; text-align: right; display: block;">${fmt(groupBalanceEff(master.id))}</span>`,
    `<span style="padding: 0 16px;"> </span>`
  ]
  
  masterCells.forEach((_, index) => {
    const cell = document.createElement('div')
    const span = document.createElement('span')

    // First column contains the drag handle, chevron, and name
    if (index === 0) {
      Object.assign(span.style, { padding: '0 16px', display: 'flex', alignItems: 'center' })

      const dragIcon = document.createElement('span')
      Object.assign(dragIcon.style, { color: dragHandleColor, marginRight: '8px' })
      dragIcon.textContent = '\u2261'

      const chevron = createChevronSVG()

      const nameSpan = document.createElement('span')
      nameSpan.textContent = String(master.name ?? '')

      span.appendChild(dragIcon)
      span.appendChild(chevron)
      span.appendChild(nameSpan)
    } else {
      // Other columns are right-aligned numeric/text values
      Object.assign(span.style, {
        padding: '0 16px',
        textAlign: 'right',
        display: 'block'
      })

      let text = ''
      if (index === 1) text = fmt(groupBudget(master.id))
      else if (index === 2) text = fmt(groupSubtotal(master.id).prior)
      else if (index === 3) text = fmt(groupSubtotal(master.id).spent)
      else if (index === 4) text = fmt(groupBalanceEff(master.id))

      span.textContent = text
    }

    cell.appendChild(span)
    masterRow.appendChild(cell)
  })

  // Replace last cell with a live bar preview (like the table)
  const masterLastCell = masterRow.lastChild as HTMLElement
  if (masterLastCell) {
    while (masterLastCell.firstChild) {
      masterLastCell.removeChild(masterLastCell.firstChild)
    }
    Object.assign(masterLastCell.style, { paddingLeft: '128px', paddingRight: '16px' })
    const wrapper = document.createElement('div')
    Object.assign(wrapper.style, { display: 'flex', alignItems: 'center', gap: '8px' })

    const gbd = groupBarData(master.id)
    const track = document.createElement('div')
    Object.assign(track.style, {
      height: '8px',
      width: '192px',
      backgroundColor: gbd.striped ? overBudgetTrackBg : trackBg,
      borderRadius: '9999px',
      overflow: 'hidden'
    })

    const fill = document.createElement('div')
    const colorHex = gbd.color === 'green' ? '#22c55e' : gbd.color === 'yellow' ? '#facc15' : '#ef4444'
    Object.assign(fill.style, {
      height: '8px',
      width: `${gbd.pct}%`,
      backgroundColor: colorHex,
      borderRadius: '9999px'
    })
    if (gbd.striped) {
      fill.style.backgroundColor = '#ef4444'
      fill.style.backgroundImage = 'repeating-linear-gradient(45deg, rgba(185, 28, 28, 0.55) 0 6px, transparent 6px 12px)'
    }
    track.appendChild(fill)

    const pct = document.createElement('span')
    pct.textContent = groupPercentLabel(master.id)
    Object.assign(pct.style, { fontSize: '12px', color: subTextColor })

    wrapper.appendChild(track)
    wrapper.appendChild(pct)
    masterLastCell.appendChild(wrapper)
  }
  
  container.appendChild(masterRow)
  
  // Only add subcategory rows if master is not collapsed
  if (!masterIsCollapsed) {
    subcategories.forEach((sub: any, subIndex: number) => {
      const isLastSub = subIndex === subcategories.length - 1
      const subRow = document.createElement('div')
      Object.assign(subRow.style, {
        display: 'grid',
        gridTemplateColumns: '288px 144px 144px 144px 144px 1fr',
        alignItems: 'center',
        padding: '8px 0',
        backgroundColor: rowBg,
        color: textColor,
        opacity: '0.7',
        borderTop: isDark ? '1px solid rgba(75, 85, 99, 0.3)' : '1px solid rgba(209, 213, 219, 0.3)',
        borderRadius: isLastSub ? '0 0 8px 8px' : '0'
      })
      
      const subCells = [
        `<span style="padding: 0 16px; padding-left: 32px;"><span style=\"color: #9ca3af; margin-right: 8px;\">≡</span>${sub.name}</span>`,
        `<span style=\"padding: 0 16px; text-align: right; display: block;\">${fmt(effectiveBudgetFor(sub.id))}</span>`,
        `<span style=\"padding: 0 16px; text-align: right; display: block;\">${fmt(priorForCategory(sub.id))}</span>`,
        `<span style=\"padding: 0 16px; text-align: right; display: block;\">${fmt(spentForCategory(sub.id))}</span>`,
        `<span style=\"padding: 0 16px; text-align: right; display: block;\">${fmt(effectiveBalanceFor(sub.id))}</span>`,
        `<span style=\"padding: 0 16px;\"> </span>`
      ]
      
      subCells.forEach((cellContent, index) => {
        const cell = document.createElement('div')
        const span = document.createElement('span')
        // Mark cellContent as used to satisfy TypeScript unused variable checks
        void cellContent

        if (index === 0) {
          // Name column with drag handle (built safely)
          Object.assign(span.style, { padding: '0 16px', paddingLeft: '48px', display: 'flex', alignItems: 'center' })

          const dragIcon = document.createElement('span')
          Object.assign(dragIcon.style, { color: subDragHandleColor, marginRight: '8px' })
          dragIcon.textContent = '\u2261'

          const nameSpan = document.createElement('span')
          nameSpan.textContent = String(sub.name ?? '')

          span.appendChild(dragIcon)
          span.appendChild(nameSpan)
        } else if (index >= 1 && index <= 4) {
          // Numeric columns
          Object.assign(span.style, {
            padding: '0 16px',
            textAlign: 'right',
            display: 'block'
          })

          let text = ''
          if (index === 1) text = fmt(effectiveBudgetFor(sub.id))
          else if (index === 2) text = fmt(priorForCategory(sub.id))
          else if (index === 3) text = fmt(spentForCategory(sub.id))
          else if (index === 4) text = fmt(effectiveBalanceFor(sub.id))

          span.textContent = text
        } else {
          // Placeholder for bar preview column
          Object.assign(span.style, { padding: '0 16px' })
          span.textContent = ' '
        }

        cell.appendChild(span)
        subRow.appendChild(cell)
      })

      // Replace last cell with a live bar preview (like the table)
      const subLastCell = subRow.lastChild as HTMLElement
      if (subLastCell) {
        while (subLastCell.firstChild) {
          subLastCell.removeChild(subLastCell.firstChild)
        }
        Object.assign(subLastCell.style, { paddingLeft: '128px', paddingRight: '16px' })
        const wrapper = document.createElement('div')
        Object.assign(wrapper.style, { display: 'flex', alignItems: 'center', gap: '8px' })

        const bd = barData(sub.id)
        const track = document.createElement('div')
        Object.assign(track.style, {
          height: '6px',
          width: '192px',
          backgroundColor: bd.striped ? overBudgetTrackBg : trackBg,
          borderRadius: '9999px',
          overflow: 'hidden'
        })

        const fill = document.createElement('div')
        const colorHex = bd.color === 'green' ? '#22c55e' : bd.color === 'yellow' ? '#facc15' : '#ef4444'
        Object.assign(fill.style, {
          height: '6px',
          width: `${bd.pct}%`,
          backgroundColor: colorHex,
          borderRadius: '9999px'
        })
        if (bd.striped) {
          fill.style.backgroundColor = '#ef4444'
          fill.style.backgroundImage = 'repeating-linear-gradient(45deg, rgba(185, 28, 28, 0.55) 0 6px, transparent 6px 12px)'
        }
        track.appendChild(fill)

        const pct = document.createElement('span')
        pct.textContent = percentLabel(sub.id)
        Object.assign(pct.style, { fontSize: '12px', color: subTextColor })

        wrapper.appendChild(track)
        wrapper.appendChild(pct)
        subLastCell.appendChild(wrapper)
      }
      
      container.appendChild(subRow)
    })
  }
  
  dragPreview.value = container
  document.body.appendChild(container)
}

const updateDragPreviewPosition = (e: DragEvent) => {
  if (dragPreview.value && e.clientX && e.clientY) {
    dragPreview.value.style.left = `${e.clientX}px`
    dragPreview.value.style.top = `${e.clientY}px`
  }
}

const onMasterDragOver = (e: DragEvent, targetMaster: any) => {
  if (!draggedMaster.value) return
  
  e.preventDefault()
  e.dataTransfer!.dropEffect = 'move'
  
  if (draggedMaster.value.id === targetMaster.id) return
  
  // Calculate insertion position based on mouse position
  const targetRect = (e.currentTarget as HTMLElement).getBoundingClientRect()
  const midpoint = targetRect.top + targetRect.height / 2
  const insertAfter = e.clientY > midpoint
  
  // Find current position of dragged item
  const draggedIndex = mastersDraggable.value.findIndex((m: any) => m.id === draggedMaster.value.id)
  const targetIndex = mastersDraggable.value.findIndex((m: any) => m.id === targetMaster.id)
  
  if (draggedIndex === -1 || targetIndex === -1) return
  
  // Calculate new position
  let newIndex = insertAfter ? targetIndex + 1 : targetIndex
  if (draggedIndex < targetIndex && insertAfter) newIndex--
  
  // Only update if position actually changed
  if (newIndex !== draggedIndex && newIndex >= 0 && newIndex <= mastersDraggable.value.length) {
    const newList = [...mastersDraggable.value]
    const [movedItem] = newList.splice(draggedIndex, 1)
    newList.splice(newIndex, 0, movedItem)
    mastersDraggable.value = newList
    
    // Update subcategories order to match
    const newSubsOrder: Record<string, any[]> = {}
    newList.forEach((master: any) => {
      if (originalSubsOrder.value[master.id]) {
        newSubsOrder[master.id] = [...originalSubsOrder.value[master.id]]
      }
    })
    subsDraggable.value = newSubsOrder
  }
}

const onMasterDrop = (e: DragEvent, _targetMaster: any) => {
  e.preventDefault()
  // Array is already updated by dragover, just save to database
  if (draggedMaster.value) {
    onMastersReorder()
  }
}

// Subcategory drag handlers
const onSubDragStart = (e: DragEvent, sub: any, parentId: string) => {
  draggedSub.value = sub
  draggedSubParent.value = parentId
  e.dataTransfer!.effectAllowed = 'move'
  e.dataTransfer!.setData('text/html', 'sub')
  
  // Save original order for potential restore
  originalMastersOrder.value = [...mastersDraggable.value]
  originalSubsOrder.value = { ...subsDraggable.value }
}

const onSubDragOver = (e: DragEvent, targetSub: any, parentId: string) => {
  if (!draggedSub.value || draggedSubParent.value !== parentId) return
  
  e.preventDefault()
  e.dataTransfer!.dropEffect = 'move'
  
  if (draggedSub.value.id === targetSub.id) return
  
  // Calculate insertion position based on mouse position
  const targetRect = (e.currentTarget as HTMLElement).getBoundingClientRect()
  const midpoint = targetRect.top + targetRect.height / 2
  const insertAfter = e.clientY > midpoint
  
  const subList = subsDraggable.value[parentId] || []
  const draggedIndex = subList.findIndex((s: any) => s.id === draggedSub.value.id)
  const targetIndex = subList.findIndex((s: any) => s.id === targetSub.id)
  
  if (draggedIndex === -1 || targetIndex === -1) return
  
  // Calculate new position
  let newIndex = insertAfter ? targetIndex + 1 : targetIndex
  if (draggedIndex < targetIndex && insertAfter) newIndex--
  
  // Only update if position actually changed
  if (newIndex !== draggedIndex && newIndex >= 0 && newIndex <= subList.length) {
    const newList = [...subList]
    const [movedItem] = newList.splice(draggedIndex, 1)
    newList.splice(newIndex, 0, movedItem)
    subsDraggable.value[parentId] = newList
  }
}

const onSubDrop = (e: DragEvent, _targetSub: any, parentId: string) => {
  e.preventDefault()
  // Array is already updated by dragover, just save to database
  if (draggedSub.value && draggedSubParent.value === parentId) {
    onSubsReorder(parentId)
  }
}

const onDragEnd = (e: DragEvent) => {
  // If drag was cancelled (dropEffect is 'none'), restore original order
  if (e.dataTransfer?.dropEffect === 'none') {
    mastersDraggable.value = [...originalMastersOrder.value]
    subsDraggable.value = { ...originalSubsOrder.value }
  }
  
  draggedMaster.value = null
  draggedSub.value = null
  draggedSubParent.value = null
  
  // Clean up floating preview
  if (dragPreview.value) {
    document.body.removeChild(dragPreview.value)
    dragPreview.value = null
  }
  
  // Remove mouse tracking
  document.removeEventListener('dragover', updateDragPreviewPosition)
  
  // Clear original orders
  originalMastersOrder.value = []
  originalSubsOrder.value = {}
}

// Sort handler for masters
const onMastersReorder = async () => {
  const list = mastersDraggable.value.length > 0 ? mastersDraggable.value : masters.value
  const ordered = list.map((m: any) => m.id)
  await store.reorderMasters(ordered)
}

// Sort handler for subs
const onSubsReorder = async (parentId: string) => {
  const list = subsDraggable.value[parentId] || []
  const ordered = list.map((s: any) => s.id)
  await reorderSubs(parentId, ordered)
}

// Tooltip state for mobile tap support
const activeTooltipId = ref<string | null>(null)
const toggleTooltip = (categoryId: string) => {
  activeTooltipId.value = activeTooltipId.value === categoryId ? null : categoryId
}

// Inline rename state & actions
const editingNameId = ref<string | null>(null)
const nameDraft = ref('')
const renameModalOpen = ref(false)
const renamingCategory = ref<any>(null)

const startRename = (sub: any) => {
  if (isProtectedMaster(sub) || isProtectedSub(sub)) return
  activeCategoryMenu.value = null // Close menu when starting rename
  
  // Below 800px, use modal; otherwise inline
  if (window.innerWidth < 800) {
    renamingCategory.value = sub
    nameDraft.value = sub.name
    renameModalOpen.value = true
  } else {
    editingNameId.value = sub.id
    nameDraft.value = sub.name
  }
}

const commitRename = async (id: string) => {
  const trimmed = (nameDraft.value || '').trim()
  if (!trimmed) { cancelRename(); return }
  await renameCategory(id, trimmed)
  cancelRename()
}

const commitRenameModal = async () => {
  if (!renamingCategory.value) return
  const trimmed = (nameDraft.value || '').trim()
  if (!trimmed) { cancelRenameModal(); return }
  await renameCategory(renamingCategory.value.id, trimmed)
  cancelRenameModal()
}

const cancelRename = () => { editingNameId.value = null; nameDraft.value = '' }
const cancelRenameModal = () => { 
  renameModalOpen.value = false
  renamingCategory.value = null
  nameDraft.value = ''
}
const archive = async (sub: any) => {
  const confirmed = await confirm(`Archive ${sub.name}? This will stop carryover after this month.`, {
    title: 'Archive Category',
    confirmText: 'Archive',
    cancelText: 'Cancel',
    variant: 'default'
  })
  
  if (confirmed) {
    await store.archiveCategory(sub.id)
    toast.success('Category archived')
  }
}

// Archive state helpers
const isArchived = (sub: any) => !!sub.archived_at
const archivedMonthKey = (sub: any) => {
  if (!sub.archived_at) return ''
  const d = new Date(sub.archived_at)
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-01`
}
const isCurrentMonthArchive = (sub: any) => archivedMonthKey(sub) === (selectedMonth.value ? `${selectedMonth.value.getFullYear()}-${String(selectedMonth.value.getMonth()+1).padStart(2,'0')}-01` : '')
const isBeforeArchiveMonth = (sub: any) => {
  if (!sub.archived_at) return false
  const a = new Date(sub.archived_at)
  const s = new Date(selectedMonth.value)
  s.setDate(1); a.setDate(1)
  return s < a
}
const archivedLabel = (sub: any) => {
  const d = new Date(sub.archived_at)
  return `archived in ${d.toLocaleString('en-US', { month: 'short' })} ${d.getFullYear()}`
}

const canDelete = (id: string) => !store.categoryHasAnyTransactions(id)

const removeCategory = async (sub: any) => {
  if (!canDelete(sub.id)) {
    toast.error('This category has transactions and cannot be deleted. Please archive it instead.')
    return
  }
  
  const confirmed = await confirm(`Delete ${sub.name}? This cannot be undone.`, {
    title: 'Delete Category',
    confirmText: 'Delete',
    cancelText: 'Cancel',
    variant: 'danger'
  })
  
  if (confirmed) {
    try {
      await deleteCategoryIfUnused(sub.id)
      toast.success('Category deleted')
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : 'Failed to delete category')
    }
  }
}

const removeMaster = async (master: any) => {
  if (hasCurrentSubs(master.id)) {
    toast.error('This master has sub-categories. Archive or delete subs first.')
    return
  }
  
  const confirmed = await confirm(`Delete ${master.name}? This cannot be undone.`, {
    title: 'Delete Master Category',
    confirmText: 'Delete',
    cancelText: 'Cancel',
    variant: 'danger'
  })
  
  if (confirmed) {
    try {
      await deleteMasterIfNoSubTransactionsEver(master.id)
      toast.success('Master category deleted')
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : 'Failed to delete master category')
    }
  }
}

const jumpToArchivedMonth = (sub: any) => {
  if (!sub.archived_at) return
  const d = new Date(sub.archived_at)
  selectedMonth.value = new Date(d.getFullYear(), d.getMonth(), 1)
}

// Master helpers
const hasCurrentSubs = (masterId: string) => (subsByParent.value.get(masterId) || []).length > 0
const hadAnySubsEver = (masterId: string) => (categories.value || []).some((c: any) => c.parent_id === masterId)
const canArchiveMaster = (master: any) => isCurrentMonthSelected.value && !hasCurrentSubs(master.id) && hadAnySubsEver(master.id)

// Protected categories: master "Other" and subs "Uncategorized", "Investments", "Savings", "Debts"
const isProtectedMaster = (c: any) => !c.parent_id && String(c.name || '').toLowerCase() === 'other'
const isProtectedSub = (c: any) => {
  if (!c?.parent_id) return false
  const name = String(c.name || '').toLowerCase()
  return name === 'uncategorized' || name === 'investments' || name === 'savings' || name === 'debts'
}

// Tooltip text for special auto-classified categories
const getCategoryTooltip = (c: any): string | undefined => {
  if (!c?.parent_id) return undefined
  const name = String(c.name || '').toLowerCase()
  switch (name) {
    case 'investments':
      return 'Transfers to investment accounts (stocks, crypto, etc.) are automatically classified as Investments'
    case 'savings':
      return 'Transfers to off-budget accounts with a positive balance are automatically classified as Savings'
    case 'debts':
      return 'Transfers to off-budget accounts with a negative balance are automatically classified as Debts'
    default:
      return undefined
  }
}

// Cleanup
onUnmounted(() => {
  document.removeEventListener('click', handleClickOutside)
  document.removeEventListener('click', handleClickOutsideTable)
  try {
    const bc = new BroadcastChannel('transactions-bc')
    bc.close()
  } catch {}
})
</script>

<style scoped>
/* Budget table styling - remove default borders */
.budget-table {
  border-collapse: separate;
  border-spacing: 0;
}

.budget-table thead tr {
  border: none;
}

.budget-table thead th {
  border: none;
  font-weight: 600;
}

/* Master and sub rows - card-like appearance with connected borders */
.budget-tbody .master-row,
.budget-tbody .sub-row {
  transition: background-color 0.15s ease, transform 0.2s ease, opacity 0.2s ease;
}

/* Increase z-index when menu is active to ensure dropdown appears above other rows */
.budget-tbody .master-row.menu-active,
.budget-tbody .sub-row.menu-active {
  position: relative;
  z-index: 100;
}

/* Master row border radius handling - applied to row for immediate updates on hover */
.budget-tbody .master-row {
  position: relative;
}

.budget-tbody .master-row.master-collapsed {
  border-radius: 0.5rem;
}

.budget-tbody .master-row.master-expanded {
  border-radius: 0.5rem 0.5rem 0 0;
}

/* First and last cells clip to row's border-radius */
.budget-tbody .master-row td:first-child {
  border-top-left-radius: inherit;
  border-bottom-left-radius: inherit;
}

.budget-tbody .master-row td:last-child {
  border-top-right-radius: inherit;
  border-bottom-right-radius: inherit;
}

/* Sub rows - last one gets bottom rounding */
.budget-tbody .sub-row.last-sub {
  border-radius: 0 0 0.5rem 0.5rem;
}

.budget-tbody .sub-row.last-sub td:first-child {
  border-bottom-left-radius: 0.5rem;
}

.budget-tbody .sub-row.last-sub td:last-child {
  border-bottom-right-radius: 0.5rem;
}

/* Sub rows have subtle dividing border for visual separation within the group */
.budget-tbody .sub-row {
  border-top-width: 1px;
}

/* Spacer rows - invisible spacing between cards */
.spacer-row {
  pointer-events: none;
}

.spacer-row td {
  padding: 0 !important;
  border: none !important;
}

/* Remove default table borders except where explicitly added */
.budget-table tr,
.budget-table td,
.budget-table th {
  border: none;
}

/* Drag and drop visual feedback */
tr[draggable="true"]:active {
  cursor: grabbing;
}

/* Dragging states - minimal styling */
.dragging-master {
  opacity: 0.5;
  z-index: 1000;
  position: relative;
}

.dragging-sub {
  opacity: 0.5;
  z-index: 1000;
  position: relative;
}

/* Hide number input spinners */
.no-spinners::-webkit-outer-spin-button,
.no-spinners::-webkit-inner-spin-button {
  -webkit-appearance: none;
  margin: 0;
}

.no-spinners[type=number] {
  -moz-appearance: textfield;
  appearance: textfield;
}

.budget-bar-striped {
  background-color: #ef4444;
  background-image: repeating-linear-gradient(45deg, rgba(185, 28, 28, 0.55) 0 6px, transparent 6px 12px);
}

/* Ultrawide screens: make bars grow */
@media (min-width: 1920px) {
  .budget-bar-item {
    min-width: 320px !important; /* Increased from 240px */
  }
  
  .budget-bar-width {
    width: 20rem !important; /* w-80 - increased from w-56 */
  }
}

/* Responsive header layout: revert to 3 columns at 921px-1023px */
@media (min-width: 921px) and (max-width: 1023px) {
  .budget-header-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr)) !important;
  }
  
  .budget-bars-container {
    grid-column: 2 / 3 !important;
    grid-row-start: 1 !important;
    justify-content: center !important;
    margin-top: 0 !important;
  }
  
  .budget-bar-item {
    min-width: 200px !important;
  }
  
  .budget-bar-width {
    width: 12rem !important; /* w-48 */
  }
}

/* Ensure correct order at 1190px-1024px and under 920px */
@media (max-width: 1190px) and (min-width: 1024px) {
  .budget-header-grid {
    grid-template-rows: auto auto;
  }
  
  .budget-month-selector {
    grid-column: 1 !important;
    grid-row: 1 !important;
    gap: 1rem !important; /* Increased spacing between buttons and month */
  }
  
  .budget-bars-container {
    grid-column: 1 / 3 !important;
    grid-row: 2 !important;
    justify-content: space-between !important;
    margin-top: 1rem !important;
    gap: 2rem !important; /* Increased spacing between bars */
  }
  
  .budget-bar-item {
    min-width: 220px !important; /* Wider bars */
  }
  
  .budget-bar-width {
    width: 13rem !important; /* w-52 - wider bars */
  }
  
  .budget-disc-income {
    grid-column: 2 !important;
    grid-row: 1 !important;
    justify-content: flex-end !important;
  }
  
  .budget-disc-income-row {
    gap: 1.5rem !important; /* Increased spacing between label and value */
  }
}

@media (max-width: 920px) and (min-width: 701px) {
  .budget-header-grid {
    grid-template-rows: auto auto;
  }
  
  .budget-month-selector {
    grid-column: 1 !important;
    grid-row: 1 !important;
    gap: 1rem !important; /* Increased spacing between buttons and month */
  }
  
  .budget-bars-container {
    grid-column: 1 / 3 !important;
    grid-row: 2 !important;
    justify-content: space-between !important;
    margin-top: 1rem !important;
    gap: 2rem !important; /* Increased spacing between bars */
  }
  
  .budget-bar-item {
    min-width: 220px !important; /* Wider bars */
  }
  
  .budget-bar-width {
    width: 13rem !important; /* w-52 - wider bars */
  }
  
  .budget-disc-income {
    grid-column: 2 !important;
    grid-row: 1 !important;
    justify-content: flex-end !important;
  }
  
  .budget-disc-income-row {
    gap: 1.5rem !important; /* Increased spacing between label and value */
  }
}

@media (max-width: 920px) {
  .budget-header-grid {
    grid-template-rows: auto auto;
  }
  
  .budget-month-selector {
    grid-column: 1 !important;
    grid-row: 1 !important;
  }
  
  .budget-bars-container {
    grid-column: 1 / 3 !important;
    grid-row: 2 !important;
    justify-content: space-between !important;
    margin-top: 1rem !important;
  }
  
  .budget-disc-income {
    grid-column: 2 !important;
    grid-row: 1 !important;
    justify-content: flex-end !important;
  }
}

/* Mobile adjustments for screens under 485px */
@media (max-width: 485px) {
  .budget-month-selector {
    gap: 0.8rem !important; /* Further reduced spacing between arrows and month */
  }
  
  .budget-month-display {
    min-width: 0 !important; /* Remove min-width constraint */
    padding: 0 0.25rem !important; /* Add minimal padding if needed, or remove entirely */
  }
  
  .budget-month-button {
    width: 1.5rem !important; /* Reduced from w-8 (2rem) to w-6 (1.5rem) */
    height: 1.5rem !important;
    font-size: 0.75rem !important; /* Reduced button text size */
    margin: 0 !important; /* Remove any default margins */
  }
  
  .budget-month-label {
    font-size: 1.5rem !important; /* Reduced from text-3xl (1.875rem) */
    line-height: 1.2 !important;
  }
  
  .budget-year-label {
    font-size: 1.125rem !important; /* Reduced from text-2xl (1.5rem) */
    line-height: 1.2 !important;
  }
  
  .budget-bar-text {
    font-size: 0.75rem !important; /* Reduced from text-sm (0.875rem) */
  }
  
  .budget-bar-subtext {
    font-size: 0.625rem !important; /* Reduced from text-xs (0.75rem) */
  }
  
  .budget-bar-width {
    width: 10rem !important; /* Reduced bar width - w-40 */
  }
  
  .budget-disc-income-row {
    gap: 0.5rem !important; /* Reduced spacing between label and value */
  }
  
  .budget-disc-income-row:first-child .budget-disc-income-label,
  .budget-disc-income-row:first-child .budget-disc-income-value {
    font-size: 0.75rem !important; /* Reduced from text-sm (0.875rem) for Disc. Income */
  }
  
  .budget-disc-income-row:not(:first-child) .budget-disc-income-label,
  .budget-disc-income-row:not(:first-child) .budget-disc-income-value {
    font-size: 0.625rem !important; /* Reduced from text-xs (0.75rem) for Inflows/Outflows */
  }
}

/* Very small screens: stack all items in separate rows, centered, hide disc income */
@media (max-width: 417px) {
  .budget-header-grid {
    grid-template-columns: 1fr !important;
    grid-template-rows: auto auto auto !important;
    justify-items: center !important;
  }
  
  .budget-month-selector {
    grid-column: 1 !important;
    grid-row: 1 !important;
    justify-content: center !important;
    width: 100% !important;
  }
  
  .budget-bars-container {
    grid-column: 1 !important;
    grid-row: 2 !important;
    flex-direction: column !important;
    align-items: center !important;
    gap: 1rem !important;
    width: 100% !important;
    margin-top: 1rem !important;
  }
  
  .budget-bar-item {
    width: 100% !important;
    max-width: 100% !important;
    display: flex !important;
    flex-direction: column !important;
    align-items: center !important;
  }
  
  .budget-bar-width {
    width: 100% !important;
    max-width: 18rem !important;
  }
  
  .budget-disc-income {
    display: none !important; /* Hide disc income on very small screens */
  }
  
  /* Move the second bar to row 3 */
  .budget-bars-container > .budget-bar-item:first-child {
    order: 1;
  }
  
  .budget-bars-container > .budget-bar-item:last-child {
    order: 2;
  }
}

/* Compact table columns at 1071px and below */
@media (max-width: 1070px) {
  /* Make all columns smaller font - more specific selectors */
  .budget-table thead th,
  .budget-table tbody td,
  .budget-table tfoot td,
  .budget-table th *,
  .budget-table td *,
  .budget-table td input,
  .budget-table td button,
  .budget-table td span,
  .budget-table td div {
    font-size: 0.7rem !important;
  }
  
  /* Target Carry (3rd), Spent (4th), Balance (5th) columns */
  .budget-table th:nth-child(3),
  .budget-table td:nth-child(3) {
    width: auto !important;
    white-space: nowrap !important;
    padding-left: 0.25rem !important;
    padding-right: 0.125rem !important;
  }
  
  .budget-table th:nth-child(4),
  .budget-table td:nth-child(4) {
    width: auto !important;
    white-space: nowrap !important;
    padding-left: 0.125rem !important;
    padding-right: 0.125rem !important;
  }
  
  .budget-table th:nth-child(5),
  .budget-table td:nth-child(5) {
    width: auto !important;
    white-space: nowrap !important;
    padding-left: 0.125rem !important;
    padding-right: 0.25rem !important;
  }
  
  /* Reduce spacing for the last column (% spent bar) */
  .budget-table th:nth-child(6),
  .budget-table td:nth-child(6) {
    padding-left: 0.5rem !important;
  }
}

/* Hide "Add Category" text below 1060px, show only icon */
@media (max-width: 1059px) {
  .add-category-text {
    display: none !important;
  }
}

/* Ultra-compact mode below 800px */
@media (max-width: 799px) {
  /* Make all text even smaller */
  .budget-table thead th,
  .budget-table tbody td,
  .budget-table tfoot td,
  .budget-table th *,
  .budget-table td *,
  .budget-table td input,
  .budget-table td button,
  .budget-table td span,
  .budget-table td div {
    font-size: 0.625rem !important; /* 10px */
  }
  
  /* Carry, Spent, Balance columns - minimal consistent padding with left alignment */
  .budget-table th:nth-child(3),
  .budget-table td:nth-child(3) {
    padding-left: 0.25rem !important;
    padding-right: 0.25rem !important;
    width: auto !important;
    white-space: nowrap !important;
  }
  
  .budget-table th:nth-child(4),
  .budget-table td:nth-child(4) {
    padding-left: 0.25rem !important;
    padding-right: 0.25rem !important;
    width: auto !important;
    white-space: nowrap !important;
  }
  
  .budget-table th:nth-child(5),
  .budget-table td:nth-child(5) {
    padding-left: 0.25rem !important;
    padding-right: 0.5rem !important;
    width: auto !important;
    white-space: nowrap !important;
  }
  
  /* Reduce category column width and add left padding */
  .budget-table th:nth-child(1),
  .budget-table td:nth-child(1) {
    max-width: 120px !important;
    padding-left: 0.5rem !important;
    padding-right: 0.25rem !important;
  }
  
  /* Reduce budgeted column */
  .budget-table th:nth-child(2),
  .budget-table td:nth-child(2) {
    padding-left: 0.25rem !important;
    padding-right: 0.25rem !important;
  }
  
  /* Make budgeted input even smaller */
  .budget-table td input {
    width: 3.5rem !important; /* 56px */
    padding: 0.125rem 0.25rem !important;
  }
  
  /* Reduce progress bar container width - only target the outer container */
  .budget-table th:nth-child(6) > div > div[class*="rounded-full"]:first-child,
  .budget-table td:nth-child(6) > div > div[class*="rounded-full"]:first-child {
    width: 4rem !important; /* 64px */
    max-width: 4rem !important;
  }
  
  /* Reduce last column padding */
  .budget-table th:nth-child(6),
  .budget-table td:nth-child(6) {
    padding-left: 0.5rem !important;
    padding-right: 0.25rem !important;
  }
}

/* Extra compact mode below 690px - use zero-width trick */
@media (max-width: 689px) {
  /* Carry column - zero width with left spacing */
  .budget-table th:nth-child(3),
  .budget-table td:nth-child(3) {
    width: 0 !important;
    min-width: 0 !important;
    max-width: 0 !important;
    overflow: visible !important;
    white-space: nowrap !important;
    padding-left: 0.75rem !important; /* More space after Budgeted */
    padding-right: 3.5rem !important; /* ~56px gap after Carry */
    text-align: left !important;
  }
  
  /* Spent column - zero width with spacing */
  .budget-table th:nth-child(4),
  .budget-table td:nth-child(4) {
    width: 0 !important;
    min-width: 0 !important;
    max-width: 0 !important;
    overflow: visible !important;
    white-space: nowrap !important;
    padding-left: 0.75rem !important; /* More space after Carry */
    padding-right: 3.5rem !important; /* ~56px gap after Spent */
    text-align: left !important;
  }
  
  /* Balance column - zero width with spacing */
  .budget-table th:nth-child(5),
  .budget-table td:nth-child(5) {
    width: 0 !important;
    min-width: 0 !important;
    max-width: 0 !important;
    overflow: visible !important;
    white-space: nowrap !important;
    padding-left: 0.125rem !important;
    padding-right: 3.5rem !important; /* ~56px gap before progress bar */
    text-align: left !important;
  }
  
  /* Align Carry header flex container to left */
  .budget-table th:nth-child(3) div {
    justify-content: flex-start !important;
  }
  
  /* Reduce budgeted column spacing */
  .budget-table th:nth-child(2),
  .budget-table td:nth-child(2) {
    padding-right: 0.125rem !important;
  }
  
  /* Make budgeted input even smaller */
  .budget-table td input {
    width: 3rem !important; /* 48px */
  }
  
  /* Reduce progress bar container width further - only target the outer container */
  .budget-table th:nth-child(6) > div > div[class*="rounded-full"]:first-child,
  .budget-table td:nth-child(6) > div > div[class*="rounded-full"]:first-child {
    width: 3rem !important; /* 48px */
    max-width: 3rem !important;
  }
  
  /* Reduce last column padding */
  .budget-table th:nth-child(6),
  .budget-table td:nth-child(6) {
    padding-left: 0.125rem !important;
  }
}

/* Truncate category names below 595px */
@media (max-width: 594px) {
  .budget-table td:nth-child(1) {
    max-width: 80px !important;
    overflow: hidden !important;
    text-overflow: ellipsis !important;
    white-space: nowrap !important;
  }
}

/* Hide Carry column below 540px */
@media (max-width: 539px) {
  .budget-table th:nth-child(3),
  .budget-table td:nth-child(3) {
    display: none !important;
  }
}

/* Hide Spent column below 460px */
@media (max-width: 459px) {
  .budget-table th:nth-child(4),
  .budget-table td:nth-child(4) {
    display: none !important;
  }
  
  /* Add more spacing between Budgeted and Balance */
  .budget-table th:nth-child(5),
  .budget-table td:nth-child(5) {
    padding-left: 1.5rem !important;
  }
}

/* Hide % spent number below 435px */
@media (max-width: 434px) {
  .budget-table td:nth-child(6) div.flex div.text-xs {
    display: none !important;
  }
}
</style>

<!-- Unscoped styles for light mode overrides that need to target html element -->
<style>
/* Light mode only: darker background and blue hover */
html:not(.dark) .budget-tbody tr.master-row,
html:not(.dark) .budget-tbody tr.sub-row,
html:not(.dark) .budget-table tfoot tr {
  background-color: #e6e6e6 !important;
}

/* Hover states only on devices that support proper hover (desktop with mouse) */
@media (hover: hover) {
  html:not(.dark) .budget-tbody tr.master-row:hover,
  html:not(.dark) .budget-tbody tr.sub-row:hover {
    background-color: #E2E2E2 !important;
  }
  
  html.dark .budget-tbody tr.master-row:hover,
  html.dark .budget-tbody tr.sub-row:hover {
    background-color: #1f2937 !important;
  }
}
</style> 
