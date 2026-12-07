<template>
  <div class="px-8 pt-0 pb-0 max-[549px]:px-4 max-[415px]:px-2 h-full flex flex-col overflow-visible">
    <!-- Tabs: filter-style card -->
    <div class="card px-6 max-[415px]:px-3 pt-10 max-[415px]:pt-6 pb-4 max-[415px]:pb-2 flex items-center gap-3 max-[415px]:gap-2 flex-shrink-0 -mt-6 rounded-t-none relative z-10">
      <div class="flex items-center gap-3 w-full relative">
        <nav 
          ref="statisticsNav"
          @scroll="updateStatisticsScrollState"
          class="flex items-center gap-3 md:gap-4 overflow-x-auto scroll-smooth scrollbar-hide"
          role="tablist"
          aria-label="Statistics sections"
        >
          <!-- Scrollable content wrapper -->
          <div class="flex items-center gap-3 md:gap-4 flex-nowrap pt-0.5 pb-0.5 pr-0.5">
            <button
              v-for="tab in tabs"
              :key="tab.id"
              :id="`tab-${tab.id}`"
              type="button"
              role="tab"
              :aria-selected="activeTab === tab.id"
              :aria-controls="`panel-${tab.id}`"
              class="sidebar-item basic3d-light dark:basic3d-dark dashboard-control text-xs py-1.5 px-3 justify-center min-w-[110px] flex-shrink-0 whitespace-nowrap"
              :class="activeTab === tab.id ? 'statistics-tab-active' : ''"
              @click="setActiveTab(tab.id, $event)"
            >
              {{ tab.label }}
            </button>
          </div>
        </nav>
        
        <!-- Left fade gradient - fixed to wrapper viewport -->
        <div 
          v-if="showStatisticsLeftFade"
          class="absolute inset-y-0 left-0 w-12 pointer-events-none z-20 transition-opacity duration-300"
          :style="{
            willChange: 'opacity',
            background: 'linear-gradient(to right, rgb(var(--color-surface-secondary)) 0%, transparent 100%)'
          }"
        ></div>
        <!-- Right fade gradient - fixed to wrapper viewport -->
        <div 
          v-if="showStatisticsRightFade"
          class="absolute inset-y-0 right-0 w-12 pointer-events-none z-20 transition-opacity duration-300"
          :style="{
            willChange: 'opacity',
            background: 'linear-gradient(to left, rgb(var(--color-surface-secondary)) 0%, transparent 100%)'
          }"
        ></div>
      </div>
    </div>

    <!-- Panels -->
    <section class="flex-1 min-h-0 overflow-y-auto overflow-x-visible pt-4 max-[415px]:pt-2 -mx-2 px-2 max-[415px]:px-1 lg:-mx-3 lg:px-3">
      <div
        v-for="tab in tabs"
        :key="`panel-${tab.id}`"
        role="tabpanel"
        :id="`panel-${tab.id}`"
        :aria-labelledby="`tab-${tab.id}`"
        v-show="activeTab === tab.id"
        class="min-h-[200px] overflow-visible"
      >
        <div v-if="tab.id === 'overview'" class="text-gray-800 dark:text-gray-200 font-montserrat">
          <!-- Monthly Reportcard Layout -->
          <div class="grid grid-cols-1 xl:grid-cols-[440px_1fr] gap-4 max-[415px]:gap-2">
            <!-- Left Panel: Square of 4 modules -->
            <div class="grid grid-cols-[140px_1fr] max-[415px]:grid-cols-[100px_1fr] gap-4 max-[415px]:gap-2 h-fit">
              <!-- Month Selector (top-left) -->
              <div class="card p-3 max-[415px]:p-1.5 flex flex-col items-center justify-center gap-3 max-[415px]:gap-1.5">
                <div class="flex flex-col items-center gap-4 max-[415px]:gap-1.5">
                  <button
                    @click="changeOverviewMonth(-1)"
                    class="sidebar-item basic3d-light dark:basic3d-dark dashboard-control w-9 h-9 max-[415px]:w-6 max-[415px]:h-6 rounded-full flex items-center justify-center p-0 text-base max-[415px]:text-xs disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent text-gray-800 dark:text-gray-100"
                    :class="{ 'opacity-30': isAtMinOverviewMonth }"
                    type="button"
                    :disabled="overviewLoading || isAtMinOverviewMonth"
                  >▲</button>
                  <div class="text-center">
                    <div class="text-3xl max-[415px]:text-lg font-bold text-gray-900 dark:text-gray-100 leading-none">{{ overviewMonthLabel }}</div>
                    <div class="text-lg max-[415px]:text-xs font-semibold text-gray-500 dark:text-gray-400 -mt-0.5">{{ overviewYearLabel }}</div>
                  </div>
                  <button
                    @click="changeOverviewMonth(1)"
                    class="sidebar-item basic3d-light dark:basic3d-dark dashboard-control w-9 h-9 max-[415px]:w-6 max-[415px]:h-6 rounded-full flex items-center justify-center p-0 text-base max-[415px]:text-xs disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent text-gray-800 dark:text-gray-100"
                    :class="{ 'opacity-30': isCurrentMonth }"
                    type="button"
                    :disabled="overviewLoading || isCurrentMonth"
                  >▼</button>
                </div>
              </div>

              <!-- Net Income Module (top-right) -->
              <div class="card p-4 max-[415px]:p-2">
                <div class="text-[11px] max-[415px]:text-[9px] font-semibold uppercase tracking-[0.14em] text-gray-500 dark:text-gray-400 mb-1 max-[415px]:mb-0.5">Net Worth Change</div>
                <div class="text-3xl max-[415px]:text-lg font-semibold leading-tight mb-3 max-[415px]:mb-1.5 text-gray-900 dark:text-gray-100">
                  <AnimatedNumber :value="overviewNetIncome" :formatter="formatCurrency" />
                </div>
                <div class="text-xs max-[415px]:text-[9px]">
                  <div class="flex items-center justify-between mt-0 mb-3.5 max-[415px]:mb-1.5">
                    <span class="text-[13px] max-[415px]:text-[10px] text-gray-600 dark:text-gray-400 font-semibold">
                      <span class="hidden min-[415px]:inline max-[429px]:inline min-[430px]:hidden">Inv. P/L</span>
                      <span class="max-[414px]:inline min-[415px]:hidden max-[429px]:hidden min-[430px]:inline">Investment P/L</span>
                    </span>
                    <span class="text-base max-[415px]:text-xs font-semibold" :class="overviewInvestmentGains >= 0 ? 'text-profit' : 'text-loss'">
                      <AnimatedNumber :value="overviewInvestmentGains" :formatter="formatCurrency" offset="0.18em" />
                    </span>
                  </div>
                  <div class="flex items-center justify-between mb-0.5 max-[415px]:mb-0 pl-3 max-[415px]:pl-1">
                    <span class="text-gray-600 dark:text-gray-400">Inflows</span>
                    <span class="font-semibold text-gray-600 dark:text-gray-400">{{ formatCurrency(overviewIncome) }}</span>
                  </div>
                  <div class="flex items-center justify-between mb-0.5 max-[415px]:mb-0 pl-3 max-[415px]:pl-1">
                    <span class="text-gray-600 dark:text-gray-400">Outflows</span>
                    <span class="font-semibold text-gray-600 dark:text-gray-400">-{{ formatCurrency(Math.abs(overviewOutflows)) }}</span>
                  </div>
                  <div class="pt-0.5 mt-0.5 border-t border-gray-300 dark:border-zinc-600 mb-0.5 max-[415px]:my-0.5"></div>
                  <div class="flex items-center justify-between mb-0">
                    <span class="text-[13px] max-[415px]:text-[10px] text-gray-600 dark:text-gray-400 font-semibold">
                      <span class="hidden max-[490px]:inline">Disc. Income</span>
                      <span class="max-[490px]:hidden">Discretionary Income</span>
                    </span>
                    <span class="text-base max-[415px]:text-xs font-semibold" :class="overviewActualNetIncome >= 0 ? 'text-profit' : 'text-loss'">
                      {{ formatCurrency(overviewActualNetIncome) }}
                    </span>
                  </div>
                </div>
              </div>

              <!-- Assets & Debts (bottom-left) -->
              <div class="card px-2 max-[415px]:px-1.5 pt-4 max-[415px]:pt-2 pb-2 max-[415px]:pb-1.5">
                <div class="space-y-1.5 max-[415px]:space-y-0.5 text-xs max-[415px]:text-[9px] mb-2 max-[415px]:mb-1">
                  <div class="flex items-center justify-between">
                    <span class="text-gray-600 dark:text-gray-400">Assets</span>
                    <span class="font-semibold text-[#45AAF2]">
                      <span class="hidden max-[415px]:inline"><AnimatedNumber :value="overviewAssets" :formatter="formatCurrencyAbbreviatedSmall" /></span>
                      <span class="max-[415px]:hidden"><AnimatedNumber :value="overviewAssets" :formatter="formatCurrency" /></span>
                    </span>
                  </div>
                  <div class="flex items-center justify-between">
                    <span class="text-gray-600 dark:text-gray-400">Debts</span>
                    <span class="font-semibold text-[#FC5C65]">
                      <span class="hidden max-[415px]:inline"><AnimatedNumber :value="overviewDebts" :formatter="formatCurrencyAbbreviatedSmall" /></span>
                      <span class="max-[415px]:hidden"><AnimatedNumber :value="overviewDebts" :formatter="formatCurrency" /></span>
                    </span>
                  </div>
                </div>
                <!-- Mini net worth chart showing this month and last month -->
                <div class="h-48 max-[415px]:h-40 mt-0.5">
                  <canvas ref="miniNetWorthChartRef"></canvas>
                </div>
              </div>

              <!-- Budget Rings (bottom-right) -->
              <div 
                class="card px-4 max-[415px]:px-1.5 pt-4 max-[415px]:pt-2 pb-2 max-[415px]:pb-1.5 flex flex-col items-center justify-center overflow-visible"
              >
                <div class="w-full mb-3 max-[415px]:mb-1 relative">
                  <div class="text-[11px] max-[415px]:text-[9px] font-semibold uppercase tracking-[0.14em] text-gray-500 dark:text-gray-400">Budget Health</div>
                  <div class="absolute top-0 right-0 flex flex-col items-end gap-1 max-[415px]:gap-0.5 text-[11px] max-[415px]:text-[8px] text-gray-500 dark:text-gray-400 text-right">
                    <span class="flex items-center gap-1 max-[415px]:gap-0.5">
                      <span class="hidden max-[490px]:inline">Budgeted</span>
                      <span class="max-[490px]:hidden">Funds Budgeted</span>
                      <span class="w-2.5 h-2.5 max-[415px]:w-1.5 max-[415px]:h-1.5 rounded-full" :style="{ backgroundColor: budgetBalanceColor }"></span>
                    </span>
                    <span class="flex items-center gap-1 max-[415px]:gap-0.5">
                      Spent
                      <span class="w-2.5 h-2.5 max-[415px]:w-1.5 max-[415px]:h-1.5 rounded-full" :style="{ backgroundColor: budgetSpentColor }"></span>
                    </span>
                  </div>
                </div>
                <div class="relative w-48 h-48 max-[415px]:w-40 max-[415px]:h-40 mt-3 max-[415px]:mt-1 overflow-visible" @mousemove="handleBudgetMouseMove" @mouseleave="budgetHoverRing = null">
                  <!-- Outer ring: Budget balance as % of liquid funds -->
                  <svg viewBox="0 0 224 224" class="absolute inset-0 w-full h-full -rotate-90 pointer-events-none text-gray-200 dark:text-zinc-800 overflow-visible">
                    <circle
                      cx="112"
                      cy="112"
                      r="100"
                      stroke="currentColor"
                      stroke-width="18"
                      fill="none"
                    />
                    <circle
                      cx="112"
                      cy="112"
                      r="100"
                      :stroke="budgetBalanceColor"
                      stroke-width="18"
                      fill="none"
                      :stroke-dasharray="`${budgetBalancePct * 628.3} 628.3`"
                      stroke-linecap="round"
                      :style="budgetOuterRingStyle"
                    />
                  </svg>
                  <!-- Inner ring: % of budget spent -->
                  <svg viewBox="0 0 224 224" class="absolute inset-0 w-full h-full -rotate-90 pointer-events-none text-gray-200 dark:text-zinc-800 overflow-visible">
                    <circle
                      cx="112"
                      cy="112"
                      r="68"
                      stroke="currentColor"
                      stroke-width="18"
                      fill="none"
                    />
                    <circle
                      cx="112"
                      cy="112"
                      r="68"
                      :stroke="budgetSpentColor"
                      stroke-width="18"
                      fill="none"
                      :stroke-dasharray="`${budgetSpentPct * 427.3} 427.3`"
                      stroke-linecap="round"
                      :style="budgetInnerRingStyle"
                    />
                  </svg>
                  <!-- Center text -->
                  <div class="absolute inset-0 flex items-center justify-center pointer-events-none">
                    <div class="text-center">
                      <div class="text-3xl max-[415px]:text-base font-bold text-gray-900 dark:text-gray-100"><AnimatedNumber :value="budgetCenterValueNumeric" :formatter="formatBudgetPercent" offset="0.18em" /></div>
                      <div :class="['text-gray-500 dark:text-gray-400 text-center max-[415px]:text-[8px]', budgetCenterLabelClass]">
                        <template v-if="budgetHoverRing === 'outer'">
                          <div>of liquid funds</div>
                          <div>budgeted</div>
                        </template>
                        <template v-else>
                          {{ budgetCenterLabel }}
                        </template>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <!-- Right Panel: Real-time Net Worth Graph -->
            <div class="card p-4 max-[415px]:p-2 min-w-0">
              <div class="flex items-start justify-between mb-3 max-[415px]:mb-2">
                <div class="text-[11px] max-[415px]:text-[10px] font-semibold uppercase tracking-[0.14em] text-gray-500 dark:text-gray-400">
                  {{ overviewNwTitle || 'Net Worth' }}
                </div>
                <div class="flex flex-col items-end gap-1 max-[415px]:gap-0.5">
                  <div class="text-3xl max-[415px]:text-xl font-extrabold text-gray-900 dark:text-gray-100 leading-tight">
                    <AnimatedNumber :value="overviewNwDisplayValue" :formatter="formatCurrency" />
                  </div>
                  <div v-if="overviewNwFirstValue" class="flex items-center gap-3 max-[415px]:gap-1.5 text-[11px] max-[415px]:text-[10px] font-semibold">
                    <span class="flex items-center gap-1" :class="overviewNwChangeAbs >= 0 ? 'text-profit' : 'text-loss'">
                      <span>{{ overviewNwChangeAbs >= 0 ? '▲' : '▼' }}</span>
                      <span>{{ formatCurrency(Math.abs(overviewNwChangeAbs)) }}</span>
                    </span>
                    <span :class="overviewNwChangePct >= 0 ? 'text-profit' : 'text-loss'">
                      ({{ (overviewNwChangePct * 100).toFixed(2) }}%)
                    </span>
                  </div>
                </div>
              </div>
              <div class="overview-rt-chart w-full overflow-hidden min-h-[260px] max-[415px]:min-h-[180px]">
                <NetWorthRealtimeChart
                  :labels="overviewRtLabels"
                  :values="overviewRtValues"
                  :range="mapInternalToDisplay(overviewRtRange)"
                  :format-currency="formatCurrency"
                  :date-only-tooltip="true"
                  :show-x-axis="true"
                  :enable-morph-animation="false"
                  @update:range="handleOverviewRtRangeChange"
                  @update:hoverIndex="(i: number | null) => overviewRtHoverIndex = i"
                />
              </div>
            </div>
          </div>

          <!-- Three Column Row: Investments, Daily Spending, Spending Trends -->
          <div class="grid grid-cols-1 min-[1171px]:grid-cols-3 gap-5 max-[415px]:gap-2 mt-4 max-[415px]:mt-2 max-[1023px]:pb-6">
            <!-- 1. Investments Module -->
            <div class="card pt-4 max-[415px]:pt-2 px-4 max-[415px]:px-2 pb-0 min-h-[348px] max-[415px]:min-h-[280px] relative flex flex-col">
              <div class="text-[11px] max-[415px]:text-[10px] font-semibold uppercase tracking-[0.14em] text-gray-500 dark:text-gray-400 mb-3 max-[415px]:mb-2 pr-28 max-[415px]:pr-20">Investment Returns</div>

              <div class="absolute top-4 max-[415px]:top-2 right-4 max-[415px]:right-2 text-right flex flex-col items-end gap-0.5 max-[415px]:gap-0">
                <div class="text-xl max-[415px]:text-base font-semibold" :class="overviewInvestmentGains >= 0 ? 'text-profit' : 'text-loss'">
                  <AnimatedNumber :value="overviewInvestmentGains" :formatter="formatCurrency" />
                </div>
                <div class="text-xl max-[415px]:text-base font-semibold" :class="overviewInvestmentReturnPct >= 0 ? 'text-profit' : 'text-loss'">
                  {{ (overviewInvestmentReturnPct * 100).toFixed(2) }}%
                </div>
              </div>

              <!-- Returns by asset class (absolute fiat, bars above/below zero) -->
              <div class="flex-1 min-h-0">
                <Bar
                  v-if="overviewInvestmentsChartData.labels.length > 0"
                  :data="overviewInvestmentsChartData"
                  :options="overviewInvestmentsChartOptions"
                  :plugins="[overviewInvestmentsLabelsPlugin]"
                />
                <div v-else-if="isInvestmentPLLoading || overviewLoading" class="flex items-center justify-center h-full">
                  <svg class="w-4 h-4 animate-spin text-gray-400" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                    <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
                    <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                  </svg>
                </div>
                <div v-else class="flex items-center justify-center h-full text-xs text-gray-400 dark:text-gray-500">
                  No investment data
                </div>
              </div>
            </div>

            <!-- 2. Daily Spending Module -->
            <div class="card pt-4 max-[415px]:pt-2 px-4 max-[415px]:px-2 pb-0 min-h-[348px] max-[415px]:min-h-[280px] relative">
              <div class="text-[11px] max-[415px]:text-[10px] font-semibold uppercase tracking-[0.14em] text-gray-500 dark:text-gray-400 mb-3 max-[415px]:mb-2">Daily Spending</div>

              <div class="absolute top-4 max-[415px]:top-2 right-4 max-[415px]:right-2 flex flex-col items-end gap-0.5 max-[415px]:gap-0">
                <div class="text-3xl max-[415px]:text-xl font-extrabold text-gray-900 dark:text-gray-100">
                  {{ formatCurrency(overviewDailySpendingAvg) }}
                </div>
                <div class="text-xs max-[415px]:text-[10px] text-gray-500 dark:text-gray-400">Ø Daily Spending</div>
              </div>

              <!-- Mini bar chart of daily spending -->
              <div class="h-[320px] max-[415px]:h-[240px]">
                <Bar v-if="overviewDailySpendingData.labels.length > 0" :data="overviewDailySpendingData" :options="overviewDailySpendingOptions" :plugins="[overviewDailySpendingAvgLinePlugin]" />
                <div v-else-if="overviewLoading" class="flex items-center justify-center h-full">
                  <svg class="w-4 h-4 animate-spin text-gray-400" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                    <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
                    <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                  </svg>
                </div>
                <div v-else class="flex items-center justify-center h-full text-xs text-gray-400 dark:text-gray-500">
                  No spending data
                </div>
              </div>
            </div>

            <!-- 3. Spending Trends Module -->
            <div class="card pt-4 max-[415px]:pt-2 px-4 max-[415px]:px-2 pb-0 min-h-[348px] max-[415px]:min-h-[280px]">
              <div class="text-[11px] max-[415px]:text-[10px] font-semibold uppercase tracking-[0.14em] text-gray-500 dark:text-gray-400 mb-3 max-[415px]:mb-2">Spending Trends</div>

              <!-- Mini stacked bar chart comparing two months -->
              <div class="h-[320px] max-[415px]:h-[240px]">
                <Bar v-if="overviewSpendingTrendsData.labels.length > 0" :data="overviewSpendingTrendsData" :options="overviewSpendingTrendsOptions" :plugins="[overviewSpendingTrendsInlinePlugin]" />
                <div v-else-if="overviewLoading" class="flex items-center justify-center h-full">
                  <svg class="w-4 h-4 animate-spin text-gray-400" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                    <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
                    <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                  </svg>
                </div>
                <div v-else class="flex items-center justify-center h-full text-xs text-gray-400 dark:text-gray-500">
                  No spending data
                </div>
              </div>
            </div>
          </div>
        </div>

        <div v-else-if="tab.id === 'spending'" class="text-gray-800 dark:text-gray-200 font-montserrat">
          <nav class="subnav-tabs" aria-label="Spending sub tabs">
            <button
              v-for="s in spendingTabs"
              :key="s.id"
              type="button"
              class="subnav-tab max-[433px]:text-[10px]"
              :class="spendingActive === s.id ? 'subnav-tab-active' : ''"
              @click="spendingActive = s.id"
            >
              {{ s.label }}
            </button>
          </nav>

          <div v-if="spendingActive === 'trends'" class="grid grid-cols-1 md:grid-cols-[1fr,320px] gap-0">
            <div class="card card-with-tabs p-4 max-[765px]:mb-3">
              <SpendingTrendsChart
                :data="spendingChart as any"
                :range="trendsRange"
                :grouping="spendingGrouping"
                :format-currency="formatCurrencySpending"
                :hover-category="hoverCategory"
                :hover-month="hoverMonth"
                :disabled-categories="disabledTrendsCategoriesArr"
                :disabled-months="disabledTrendsMonthsArr"
                @update:range="(v) => trendsRange = v"
                @update:grouping="(v) => spendingGrouping = v"
              />
            </div>
            <SpendingTrendsSidebar
              :average="spendingAverage"
              :categories="trendsSidebarCategories"
              :months="allSpendingMonths"
              :view="spendingSidebarView"
              :show-switch="true"
              :format-currency="formatCurrencySpending"
              :enable-toggle="true"
              :disabled-labels="disabledTrendsCategoriesArr"
              :disabled-months="disabledTrendsMonthsArr"
              @update:view="(v) => spendingSidebarView = v"
              @hover-category="handleHoverCategoryTrends"
              @leave-category="handleLeaveCategoryTrends"
              @hover-month="handleHoverMonthTrends"
              @leave-month="handleLeaveMonthTrends"
              @toggle-category="toggleDisabledTrendsCategory"
              @toggle-month="toggleDisabledTrendsMonth"
            />
          </div>

          <div v-else-if="spendingActive === 'byCategory'" class="grid grid-cols-1 md:grid-cols-[1fr,320px] gap-0">
            <div class="card card-with-tabs p-4 max-[765px]:mb-3">
              <DonutChart
                :labels="categoryChartLabels"
                :values="categoryChartValues"
                :colors="categoryChartColors"
                :range="donutRange"
                :show-grouping="true"
                :grouping="spendingGrouping"
                :format-currency="formatCurrencySpending"
                :hover-label="categoryHoverForChart"
                :show-range="true"
                :top-padding="24"
                :disabled-labels="disabledCategoryLabelsArr"
                :range-options="filteredRangeOptions"
                height-class="h-[79vh] min-h-[550px] max-[765px]:h-[40vh] max-[765px]:min-h-[275px]"
                @update:range="(v) => donutRange = v"
                @update:grouping="(v) => spendingGrouping = v"
              />
            </div>
            <SpendingTrendsSidebar
              :title="'Total by Category'"
              :average="spendingAverage"
              :categories="categoryLegendItems"
              :months="spendingMonths"
              :view="'categories'"
              :show-switch="false"
              :format-currency="formatCurrencySpending"
              :enable-toggle="true"
              :disabled-labels="disabledCategoryLabelsArr"
              :other-items="categoryOtherItems"
              :other-collapsed="categoryOtherCollapsed"
              :other-color="categoryAgg.otherColor"
              @hover-category="handleHoverCategoryCategory"
              @leave-category="handleLeaveCategoryCategory"
              @toggle-category="toggleDisabledCategory"
              @toggle-other="categoryOtherCollapsed = !categoryOtherCollapsed"
            />
          </div>

          <div v-else-if="spendingActive === 'byTag'" class="grid grid-cols-1 md:grid-cols-[1fr,320px] gap-0">
          <div class="card card-with-tabs p-4 pt-5 max-[765px]:mb-3">
              <DonutChart
                :labels="tagChartLabels"
                :values="tagChartValues"
                :colors="tagChartColors"
                :range="donutRange"
                :format-currency="formatCurrencySpending"
                :hover-label="tagHoverForChart"
                :show-range="true"
                :top-padding="24"
                :disabled-labels="disabledTagLabelsArr"
                :range-options="filteredRangeOptions"
                height-class="h-[79vh] min-h-[550px] max-[765px]:h-[40vh] max-[765px]:min-h-[275px]"
                @update:range="(v) => donutRange = v"
              />
            </div>
            <SpendingTrendsSidebar
              :title="'Total by Tag'"
              :average="spendingAverage"
              :categories="tagLegendItems"
              :months="spendingMonths"
              :view="'categories'"
              :show-switch="false"
              :format-currency="formatCurrencySpending"
              :enable-toggle="true"
              :disabled-labels="disabledTagLabelsArr"
              :other-items="tagOtherItems"
              :other-collapsed="tagOtherCollapsed"
              :other-color="tagAgg.otherColor"
              @hover-category="handleHoverCategoryTag"
              @leave-category="handleLeaveCategoryTag"
              @toggle-category="toggleDisabledTag"
              @toggle-other="tagOtherCollapsed = !tagOtherCollapsed"
            />
          </div>
        </div>

        <div v-else-if="tab.id === 'networth'" class="text-gray-800 dark:text-gray-200 font-montserrat">
          <nav class="subnav-tabs" aria-label="Net worth sub tabs">
            <button
              type="button"
              class="subnav-tab max-[433px]:text-[10px]"
              :class="networthActive === 'performance' ? 'subnav-tab-active' : ''"
              @click="networthActive = 'performance'"
            >
              Performance
            </button>
            <button
              type="button"
              class="subnav-tab max-[433px]:text-[10px]"
              :class="networthActive === 'realtime' ? 'subnav-tab-active' : ''"
              @click="networthActive = 'realtime'"
            >
              Real-Time
            </button>
            <button
              type="button"
              class="subnav-tab max-[433px]:text-[10px]"
              :class="networthActive === 'composition' ? 'subnav-tab-active' : ''"
              @click="networthActive = 'composition'"
            >
              Composition
            </button>
          </nav>

          <div v-if="networthActive === 'performance'" class="grid grid-cols-1 md:grid-cols-[1fr,320px] gap-0">
            <div class="card card-with-tabs p-4 max-[765px]:mb-3">
              <NetWorthChart
                :points="chartPoints"
                :range="selectedRange"
                :format-currency="formatCurrency"
                :live-assets="liveAssets"
                :live-debts="liveDebts"
                :live-net-worth="liveNetWorth"
                height-class="h-[79vh] min-h-[550px] max-[765px]:h-[40vh] max-[765px]:min-h-[275px]"
                @update:range="handleRangeChange"
              />
            </div>
            <NetWorthSidebar
              :rows="sidebarRows"
              :changes="sidebarChanges"
              :live-net-worth="liveNetWorth"
              :format-currency="formatCurrency"
            />
          </div>

          <div v-else-if="networthActive === 'realtime'" class="grid grid-cols-1">
            <div class="card card-with-tabs p-4 relative overflow-hidden max-[765px]:mb-3">
              <NetWorthRealtimeChart
                :labels="rtLabels"
                :values="rtValues"
                :range="mapInternalToDisplay(rtRange)"
                :format-currency="formatCurrency"
                :baseline-value="rtBaselineForSidebar"
                height-class="h-[79vh] min-h-[550px] max-[765px]:h-[60vh] max-[765px]:min-h-[400px]"
                @update:range="handleRtRangeChange"
                @update:hoverIndex="(i: number | null) => rtHoverIndex = i"
              />
            </div>
          </div>
          <div v-else class="grid grid-cols-1 md:grid-cols-[1fr,320px] gap-0">
            <div class="card card-with-tabs p-4 max-[765px]:mb-3">
              <div class="flex items-center gap-2 mb-2">
                <div class="pill-selector-group">
                  <button
                    class="pill-selector-option max-[433px]:text-[9px]"
                    :class="nwGrouping === 'grouped' ? 'pill-selector-active' : ''"
                    @click="nwGrouping = 'grouped'"
                    type="button"
                  >
                    Account Types
                  </button>
                  <button
                    class="pill-selector-option max-[433px]:text-[9px]"
                    :class="nwGrouping === 'expanded' ? 'pill-selector-active' : ''"
                    @click="nwGrouping = 'expanded'"
                    type="button"
                  >
                    Assets
                  </button>
                </div>
              </div>
              <DonutChart
                :labels="nwCompChartLabels"
                :values="nwCompChartValues"
                :colors="nwCompChartColors"
                :range="nwCompRange"
                :format-currency="formatCurrency"
                :hover-label="nwCompHoverForChart"
                :show-range="false"
                height-class="h-[77.8vh] min-h-[520px] max-[765px]:h-[40vh] max-[765px]:min-h-[275px]"
                :top-padding="24"
                :disabled-labels="nwCompDisabledArr"
                @update:range="(v) => nwCompRange = v"
              />
            </div>
            <SpendingTrendsSidebar
              :title="'Asset Composition'"
              :average="0"
              :categories="nwCompLegend"
              :months="[]"
              :view="'categories'"
              :show-switch="false"
              :format-currency="formatCurrency"
              :header-label-override="'Current Net Worth'"
              :header-value-override="Number(liveNetWorth)"
              :enable-toggle="true"
              :disabled-labels="nwCompDisabledArr"
              :other-items="nwCompOtherItems"
              :other-collapsed="nwCompOtherCollapsed"
              :other-color="nwCompAgg.otherColor"
              @hover-category="(v) => nwCompHover = stockNameToTicker.get(v) || v"
              @leave-category="() => nwCompHover = null"
              @toggle-category="toggleNwCompDisabled"
              @toggle-other="nwCompOtherCollapsed = !nwCompOtherCollapsed"
            />
          </div>
        </div>

        <div v-else-if="tab.id === 'portfolio'" class="text-gray-800 dark:text-gray-200 font-montserrat">
          <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
            <!-- AUM -->
            <div class="card pt-4 px-4 pb-2 flex flex-col justify-center relative">
              <p class="text-[11px] font-semibold uppercase tracking-[0.14em] text-gray-500 dark:text-gray-400 absolute top-4 left-4">AUM</p>
              <div class="flex flex-col items-center justify-center -mt-4 max-[767px]:pt-4 max-[767px]:pb-4">
                <div class="flex flex-col items-end">
                  <div v-if="hasAllTimePct" class="flex items-baseline gap-1 mb-1" :title="'All-time change based on returns'">
                    <span class="text-sm font-medium" :class="allTimePct >= 0 ? 'text-profit' : 'text-loss'">{{ allTimePct >= 0 ? '▲' : '▼' }}</span>
                    <span class="text-sm font-medium" :class="allTimePct >= 0 ? 'text-profit' : 'text-loss'">{{ (allTimePct * 100).toFixed(2) }}%</span>
                  </div>
                  <div class="text-4xl font-regular min-[1280px]:max-[1490px]:text-[1.75rem] min-[1280px]:max-[1490px]:font-semibold text-gray-900 dark:text-gray-100"><AnimatedNumber :value="aum" :formatter="formatAumAbbreviated" /></div>
                </div>
              </div>
            </div>

            <!-- Returns breakdown -->
            <div class="card p-4">
              <p class="text-[11px] font-semibold uppercase tracking-[0.14em] text-gray-500 dark:text-gray-400 mb-3">Returns</p>
              <div class="space-y-0.5 text-xs font-semibold px-4">
                <div class="flex items-center justify-between">
                  <span class="text-gray-600 dark:text-gray-400">AUM</span>
                  <span class="font-semibold text-gray-800 dark:text-gray-200"><AnimatedNumber :value="breakdown.aum" :formatter="formatCurrencyPortfolio" offset="0.18em" /></span>
                </div>
                <div class="flex items-center justify-between">
                  <span class="text-gray-600 dark:text-gray-400">Cost Basis</span>
                  <span class="font-semibold text-[#FC5C65]"><AnimatedNumber :value="breakdown.fundsInvested" :formatter="formatCurrencyPortfolio" offset="0.18em" /></span>
                </div>
                <div class="flex items-center justify-between">
                  <span class="text-gray-600 dark:text-gray-400">
                    <span class="max-[1279px]:inline min-[1431px]:inline hidden">Unrealized profits</span>
                    <span class="max-[1279px]:hidden min-[1431px]:hidden">Unrl. Profits</span>
                  </span>
                  <span class="font-semibold" :class="breakdown.unrealizedProfits >= 0 ? 'text-profit' : 'text-loss'"><AnimatedNumber :value="breakdown.unrealizedProfits" :formatter="formatCurrencyPortfolio" offset="0.18em" /></span>
                </div>
                <div class="flex items-center justify-between">
                  <span class="text-gray-600 dark:text-gray-400">Realized profits</span>
                  <span class="font-semibold" :class="breakdown.realizedProfits >= 0 ? 'text-profit' : 'text-loss'"><AnimatedNumber :value="breakdown.realizedProfits" :formatter="formatCurrencyPortfolio" offset="0.18em" /></span>
                </div>
                <div class="pt-1 mt-1 border-t border-gray-200 dark:border-zinc-700 flex items-center justify-between">
                  <span class="text-sm font-semibold text-gray-800 dark:text-gray-200">
                    <span class="max-[1279px]:inline min-[1431px]:inline hidden">Total Returns</span>
                    <span class="max-[1279px]:hidden min-[1431px]:hidden">Returns</span>
                  </span>
                  <span class="text-sm font-semibold text-gray-800 dark:text-gray-200"><AnimatedNumber :value="breakdown.totalReturns" :formatter="formatCurrencyPortfolio" offset="0.18em" /></span>
                </div>
              </div>
            </div>

            <!-- Volatility & Projections -->
            <div class="card pt-4 px-4 pb-2">
              <p class="text-[11px] font-semibold uppercase tracking-[0.14em] text-gray-500 dark:text-gray-400 mb-3">Volatility & Projections</p>
              <div class="space-y-1.5 text-xs font-semibold px-4">
                <div class="flex items-center justify-between">
                  <span class="text-gray-600 dark:text-gray-400">Annualized Returns</span>
                  <span class="font-semibold text-gray-800 dark:text-gray-200">{{ (risk.annualizedReturn * 100).toFixed(2) }}%</span>
                </div>
                <div class="flex items-center justify-between">
                  <span class="text-gray-600 dark:text-gray-400">Annualized Volatility</span>
                  <span class="font-semibold text-gray-800 dark:text-gray-200">{{ (Math.sqrt(risk.annualizedVariance) * 100).toFixed(2) }}%</span>
                </div>
                <div class="flex items-center justify-between">
                  <span class="text-gray-600 dark:text-gray-400">Projected Returns (1Y)</span>
                  <div class="relative group">
                    <span class="text-[10px] text-gray-500 dark:text-gray-400 cursor-help max-[1279px]:inline min-[1651px]:inline hidden">( low | mid | high )</span>
                    <svg class="w-4 h-4 text-gray-400 dark:text-gray-500 cursor-help max-[1279px]:hidden min-[1651px]:hidden min-[1280px]:inline-block" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                    <!-- Tooltip for screens outside 1280-1650px range -->
                    <div class="absolute right-0 z-10 mt-1 w-64 p-2 rounded bg-gray-900 dark:bg-zinc-800 text-white text-xs shadow-lg opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none max-[1279px]:block min-[1651px]:block hidden">
                      <div>Assumes normal distribution:</div>
                      <div class="mt-1">Low ≈ 20th percentile</div>
                      <div>Mid = 50th percentile</div>
                      <div>High ≈ 80th percentile</div>
                    </div>
                    <!-- Tooltip for screens in 1280-1650px range -->
                    <div class="absolute right-0 z-10 mt-1 w-64 p-2 rounded bg-gray-900 dark:bg-zinc-800 text-white text-xs shadow-lg opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none max-[1279px]:hidden min-[1651px]:hidden min-[1280px]:block">
                      <div>Assumes normal distribution, 50th percentile</div>
                    </div>
                  </div>
                </div>
                <div class="flex items-center justify-center mt-4 pt-1 overflow-visible" ref="projRowRef">
                  <div
                    class="flex items-center text-gray-900 dark:text-gray-100 font-medium whitespace-nowrap"
                    :style="{ transform: `scale(${projScale})`, transformOrigin: 'center center' }"
                    ref="projRowInnerRef"
                  >
                    <span class="max-[1279px]:inline min-[1651px]:inline hidden"><AnimatedNumber :value="projected.low" :formatter="formatCurrencyPortfolio" offset="0.18em" /></span>
                    <span class="mx-3 text-gray-400 dark:text-gray-500 max-[1279px]:inline min-[1651px]:inline hidden">|</span>
                    <span class="text-sm md:text-base"><AnimatedNumber :value="projected.mid" :formatter="formatCurrencyPortfolio" offset="0.2em" /></span>
                    <span class="mx-3 text-gray-400 dark:text-gray-500 max-[1279px]:inline min-[1651px]:inline hidden">|</span>
                    <span class="max-[1279px]:inline min-[1651px]:inline hidden"><AnimatedNumber :value="projected.high" :formatter="formatCurrencyPortfolio" offset="0.18em" /></span>
                  </div>
                </div>
              </div>
            </div>

            <!-- Risk-Adjusted Returns -->
            <div class="card pt-4 px-4 pb-0">
              <div class="flex items-center justify-between mb-3">
                <p class="text-[11px] font-semibold uppercase tracking-[0.14em] text-gray-500 dark:text-gray-400">Risk-Adjusted Returns</p>
                <div class="relative group">
                  <svg class="w-4 h-4 text-gray-400 dark:text-gray-500 cursor-help" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  <div class="absolute right-0 z-10 mt-1 w-56 p-2 rounded bg-gray-900 dark:bg-zinc-800 text-white text-xs shadow-lg opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none">
                    Returns relative to volatility. Over 1 is considered good.
                  </div>
                </div>
              </div>
              <div class="mt-6">
                <RiskGauge :value="risk.sharpe" />
              </div>
            </div>
          </div>

          <!-- Performance/Real-time selector for Investments -->
          <nav class="subnav-tabs mt-4" aria-label="Investments sub tabs">
            <button
              type="button"
              class="subnav-tab max-[433px]:text-[10px]"
              :class="portfolioActive === 'performance' ? 'subnav-tab-active' : ''"
              @click="portfolioActive = 'performance'"
            >
              Performance
            </button>
            <button
              type="button"
              class="subnav-tab max-[433px]:text-[10px]"
              :class="portfolioActive === 'realtime' ? 'subnav-tab-active' : ''"
              @click="portfolioActive = 'realtime'"
            >
              Real-Time
            </button>
            <button
              type="button"
              class="subnav-tab max-[433px]:text-[10px]"
              :class="portfolioActive === 'composition' ? 'subnav-tab-active' : ''"
              @click="portfolioActive = 'composition'"
            >
              Composition
            </button>
          </nav>

          <div v-if="portfolioActive === 'performance'" class="grid grid-cols-1 md:grid-cols-[1fr,320px] gap-0 portfolio-chart-row">
            <div class="card card-with-tabs p-4 portfolio-performance-chart max-[765px]:mb-3">
              <PerformanceChart
                :labels="perfLabels"
                :monthly-bars="perfBars"
                :cumulative-line="perfCumulative"
                :range="portfolioRange"
                :format-currency="formatCurrencyPortfolio"
                height-class="h-[70vh] min-h-[440px] max-[766px]:h-[35vh] max-[766px]:min-h-[220px]"
                @update:range="(v) => portfolioRange = v"
              />
            </div>
            <PortfolioAssetsSidebar
              :groups="portfolioGroups"
              :format-currency="formatCurrencyPortfolio"
              :total-portfolio-value="portfolioAum"
              @select-asset="openAssetDetail"
            />
          </div>
          <div v-else-if="portfolioActive === 'realtime'" class="grid grid-cols-1 portfolio-chart-row">
            <div class="card card-with-tabs p-4 relative overflow-hidden portfolio-realtime-chart max-[765px]:mb-3">
              <PortfolioRealtimeChart
                :labels="portfolioRtLabels"
                :values="portfolioRtValues"
                :range="mapInternalToDisplay(portfolioRtRange)"
                :format-currency="formatCurrencyPortfolio"
                :baseline-value="portfolioRtFirstValue"
                :range-type="portfolioRtRange === '1D' ? '1D' : (portfolioRtRange === '1H' ? '1H' : 'other')"
                :baseline1-d="portfolioRt1dBaselineAum"
                :baseline1-h="portfolioRt1hBaselineAum"
                @update:range="handlePortfolioRtRangeChange"
                @update:hoverIndex="(i: number | null) => portfolioRtHoverIndex = i"
              />
            </div>
          </div>
          <div v-else class="grid grid-cols-1 md:grid-cols-[1fr,320px] gap-0 portfolio-chart-row">
            <div class="card card-with-tabs p-4 portfolio-composition-chart max-[765px]:mb-3">
              <div class="flex items-center gap-2 mb-3">
                <div class="pill-selector-group">
                  <button
                    class="pill-selector-option max-[433px]:text-[9px]"
                    :class="pfGrouping === 'grouped' ? 'pill-selector-active' : ''"
                    @click="pfGrouping = 'grouped'"
                    type="button"
                  >
                    Asset Classes
                  </button>
                  <button
                    class="pill-selector-option max-[433px]:text-[9px]"
                    :class="pfGrouping === 'expanded' ? 'pill-selector-active' : ''"
                    @click="pfGrouping = 'expanded'"
                    type="button"
                  >
                    Assets
                  </button>
                </div>
              </div>
              <DonutChart
                :labels="pfCompChartLabels"
                :values="pfCompChartValues"
                :colors="pfCompChartColors"
                :range="pfCompRange"
                :format-currency="formatCurrencyPortfolio"
                :hover-label="pfCompHoverForChart"
                :show-range="false"
                :top-padding="0"
                :bottom-padding="24"
                :disabled-labels="pfCompDisabledArr"
                height-class="h-[50vh] min-h-[350px] max-[765px]:h-[25vh] max-[765px]:min-h-[175px]"
                @update:range="(v) => pfCompRange = v"
              />
            </div>
            <SpendingTrendsSidebar
              :title="'Investment Composition'"
              :average="0"
              :categories="pfCompLegend"
              :months="[]"
              :view="'categories'"
              :show-switch="false"
              :format-currency="formatCurrencyPortfolio"
              :hide-header="true"
              :enable-toggle="true"
              :disabled-labels="pfCompDisabledArr"
              :other-items="pfCompOtherItems"
              :other-collapsed="pfCompOtherCollapsed"
              :other-color="pfCompAgg.otherColor"
              @hover-category="(v) => pfCompHover = stockNameToTicker.get(v) || v"
              @leave-category="() => pfCompHover = null"
              @toggle-category="togglePfCompDisabled"
              @toggle-other="pfCompOtherCollapsed = !pfCompOtherCollapsed"
            />
          </div>
        </div>

        <div v-else-if="tab.id === 'cashflow'" class="text-gray-800 dark:text-gray-200 font-montserrat">
          <!-- Header row: tabs on left, time selector on right -->
          <div class="flex items-end justify-between">
            <nav class="subnav-tabs" aria-label="Cashflow sub tabs">
              <button
                type="button"
                class="subnav-tab"
                :class="cashflowMode === 'breakdown' ? 'subnav-tab-active' : ''"
                @click="cashflowMode = 'breakdown'"
              >
                Breakdown
              </button>
              <button
                type="button"
                class="subnav-tab"
                :class="cashflowMode === 'sankey' ? 'subnav-tab-active' : ''"
                @click="cashflowMode = 'sankey'"
              >
                Sankey
              </button>
            </nav>

            <!-- Time range selector (right side, aligned with tabs) -->
            <div class="flex items-center gap-2 -mt-1 mb-2">
              <!-- Sankey mode: dropdown -->
              <Select3D
                v-if="cashflowMode === 'sankey'"
                :model-value="sankeyRange"
                :options="sankeyRangeOptions"
                @update:model-value="(v) => sankeyRange = v as SpendingRange"
              />
              <!-- Breakdown mode: button group (above 425px) or dropdown (below 425px) -->
              <template v-else>
                <!-- Dropdown for mobile (below 425px) -->
                <Select3D
                  class="min-[425px]:hidden"
                  :model-value="cashflowRange"
                  :options="cashflowRangeOptions"
                  @update:model-value="(v) => setCashflowRange(v as CashflowRange)"
                />
                <!-- Button group for desktop (above 425px) -->
                <div class="max-[424px]:hidden flex items-center gap-2">
                  <button
                    v-for="r in cashflowRanges"
                    :key="r.id"
                    type="button"
                    class="sidebar-item basic3d-light dark:basic3d-dark dashboard-control text-xs py-1.5 px-3 justify-center"
                    :class="cashflowRange === r.id ? 'statistics-tab-active' : ''"
                    @click="setCashflowRange(r.id)"
                  >
                    {{ r.label }}
                  </button>
                </div>
              </template>
            </div>
          </div>

          <!-- Sankey Chart View -->
          <div v-if="cashflowMode === 'sankey'" class="card card-with-tabs p-6 max-[800px]:px-0 max-[800px]:py-4">
            <SankeyChart
              :transactions="sankeyTransactions"
              :categories="budgetCategories || []"
              :account-types="accountTypes || []"
              :accounts="accounts || []"
              :format-currency="formatCurrency"
              :date-range="sankeyRange"
            />
          </div>

          <!-- Summary modules row (only show in breakdown mode) -->
          <template v-else>
            <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
              <!-- Cumulative Cashflow -->
              <div class="card card-with-tabs p-4 max-[1400px]:p-3 max-[1250px]:p-2.5 max-[767px]:min-[425px]:!p-4 max-[424px]:p-2">
              <p class="text-[11px] font-semibold uppercase tracking-[0.14em] text-gray-500 dark:text-gray-400">Cumulative Cashflow</p>
              <div class="mt-4 flex items-start text-sm max-[767px]:min-[425px]:!text-sm max-[424px]:text-xs">
                <div class="text-right flex-1 pr-6 max-[1550px]:pr-4 max-[1400px]:pr-3 max-[1250px]:pr-2 max-[767px]:min-[425px]:!pr-6 max-[424px]:pr-1.5">
                  <div class="text-[#45AAF2] dark:text-[#45AAF2] font-semibold text-lg max-[1400px]:text-base max-[1250px]:text-sm max-[767px]:min-[425px]:!text-lg max-[424px]:text-xs leading-tight">
                    <span class="min-[1491px]:inline max-[1400px]:min-[1311px]:inline max-[1250px]:min-[1166px]:inline max-[1023px]:min-[947px]:inline max-[767px]:min-[425px]:inline hidden">{{ formatCurrency(cfInflows) }}</span>
                    <span class="max-[1490px]:min-[1401px]:inline max-[1310px]:min-[1251px]:inline max-[1165px]:min-[1024px]:inline max-[946px]:min-[769px]:inline max-[424px]:inline hidden">{{ formatCurrencyAbbreviated(cfInflows) }}</span>
                  </div>
                  <div class="text-gray-600 dark:text-gray-400 text-[10px] max-[1400px]:text-[9px] max-[1250px]:text-[8px] max-[767px]:min-[425px]:!text-[10px] max-[424px]:text-[7px] leading-tight -mt-0.5">Inflows</div>
                </div>
                <div class="flex items-center justify-center text-gray-400 dark:text-gray-500 pt-0.5 max-[1400px]:pt-0 max-[767px]:min-[425px]:!pt-0.5 ml-0 mr-1 max-[1400px]:mr-0.5 max-[767px]:min-[425px]:!mr-1 max-[424px]:mr-0 text-base max-[1400px]:text-sm max-[1250px]:text-xs max-[767px]:min-[425px]:!text-base max-[424px]:text-[10px] flex-shrink-0">-</div>
                <div class="text-right flex-1 pr-6 max-[1550px]:pr-4 max-[1400px]:pr-3 max-[1250px]:pr-2 max-[767px]:min-[425px]:!pr-6 max-[424px]:pr-1.5">
                  <div class="text-[#FC5C65] dark:text-[#FC5C65] font-semibold text-lg max-[1400px]:text-base max-[1250px]:text-sm max-[767px]:min-[425px]:!text-lg max-[424px]:text-xs leading-tight">
                    <span class="min-[1491px]:inline max-[1400px]:min-[1311px]:inline max-[1250px]:min-[1166px]:inline max-[1023px]:min-[947px]:inline max-[767px]:min-[425px]:inline hidden">{{ formatCurrency(cfOutflows) }}</span>
                    <span class="max-[1490px]:min-[1401px]:inline max-[1310px]:min-[1251px]:inline max-[1165px]:min-[1024px]:inline max-[946px]:min-[769px]:inline max-[424px]:inline hidden">{{ formatCurrencyAbbreviated(cfOutflows) }}</span>
                  </div>
                  <div class="text-gray-600 dark:text-gray-400 text-[10px] max-[1400px]:text-[9px] max-[1250px]:text-[8px] max-[767px]:min-[425px]:!text-[10px] max-[424px]:text-[7px] leading-tight -mt-0.5">Outflows</div>
                </div>
                <div class="flex items-center justify-center text-gray-400 dark:text-gray-500 pt-0.5 max-[1400px]:pt-0 max-[767px]:min-[425px]:!pt-0.5 ml-0 mr-1 max-[1400px]:mr-0.5 max-[767px]:min-[425px]:!mr-1 max-[424px]:mr-0 text-base max-[1400px]:text-sm max-[1250px]:text-xs max-[767px]:min-[425px]:!text-base max-[424px]:text-[10px] flex-shrink-0">=</div>
                <div class="text-right flex-1 pr-2 max-[1550px]:pr-1.5 max-[1400px]:pr-1 max-[1250px]:pr-0.5 max-[767px]:min-[425px]:!pr-2 max-[424px]:pr-0">
                  <div class="text-gray-900 dark:text-gray-100 font-semibold text-lg max-[1400px]:text-base max-[1250px]:text-sm max-[767px]:min-[425px]:!text-lg max-[424px]:text-xs leading-tight">
                    <span class="min-[1491px]:inline max-[1400px]:min-[1311px]:inline max-[1250px]:min-[1166px]:inline max-[1023px]:min-[947px]:inline max-[767px]:min-[425px]:inline hidden">{{ formatCurrency(cfNet) }}</span>
                    <span class="max-[1490px]:min-[1401px]:inline max-[1310px]:min-[1251px]:inline max-[1165px]:min-[1024px]:inline max-[946px]:min-[769px]:inline max-[424px]:inline hidden">{{ formatCurrencyAbbreviated(cfNet) }}</span>
                  </div>
                  <div class="text-gray-600 dark:text-gray-400 text-[10px] max-[1400px]:text-[9px] max-[1250px]:text-[8px] max-[767px]:min-[425px]:!text-[10px] max-[424px]:text-[7px] leading-tight -mt-0.5">Discretionary Cash Flow</div>
                </div>
              </div>
              <div class="my-3 max-[1400px]:my-2 max-[1250px]:my-1.5 max-[767px]:min-[425px]:!my-3 max-[424px]:my-1 mx-8 max-[1400px]:mx-4 max-[1250px]:mx-2 max-[767px]:min-[425px]:!mx-8 max-[424px]:mx-1 h-px bg-gray-300 dark:bg-zinc-600"></div>
              <div class="flex items-start text-sm max-[767px]:min-[425px]:!text-sm max-[424px]:text-xs">
                <div class="text-right flex-1 pr-6 max-[1550px]:pr-4 max-[1400px]:pr-3 max-[1250px]:pr-2 max-[767px]:min-[425px]:!pr-6 max-[424px]:pr-1.5">
                  <div class="text-[#45AAF2] dark:text-[#45AAF2] font-semibold text-lg max-[1400px]:text-base max-[1250px]:text-sm max-[767px]:min-[425px]:!text-lg max-[424px]:text-xs leading-tight">
                    <span class="min-[1491px]:inline max-[1400px]:min-[1311px]:inline max-[1250px]:min-[1166px]:inline max-[1023px]:min-[947px]:inline max-[767px]:min-[425px]:inline hidden">{{ formatCurrency(cfInvInflows) }}</span>
                    <span class="max-[1490px]:min-[1401px]:inline max-[1310px]:min-[1251px]:inline max-[1165px]:min-[1024px]:inline max-[946px]:min-[769px]:inline max-[424px]:inline hidden">{{ formatCurrencyAbbreviated(cfInvInflows) }}</span>
                  </div>
                  <div class="text-gray-600 dark:text-gray-400 text-[10px] max-[1400px]:text-[9px] max-[1250px]:text-[8px] max-[767px]:min-[425px]:!text-[10px] max-[424px]:text-[7px] leading-tight -mt-0.5">Investment Inflows</div>
                </div>
                <div class="flex items-center justify-center text-gray-400 dark:text-gray-500 pt-0.5 max-[1400px]:pt-0 max-[767px]:min-[425px]:!pt-0.5 ml-0 mr-1 max-[1400px]:mr-0.5 max-[767px]:min-[425px]:!mr-1 max-[424px]:mr-0 text-base max-[1400px]:text-sm max-[1250px]:text-xs max-[767px]:min-[425px]:!text-base max-[424px]:text-[10px] flex-shrink-0">-</div>
                <div class="text-right flex-1 pr-6 max-[1550px]:pr-4 max-[1400px]:pr-3 max-[1250px]:pr-2 max-[767px]:min-[425px]:!pr-6 max-[424px]:pr-1.5">
                  <div class="text-[#2BCBBA] dark:text-[#2BCBBA] font-semibold text-lg max-[1400px]:text-base max-[1250px]:text-sm max-[767px]:min-[425px]:!text-lg max-[424px]:text-xs leading-tight">
                    <span class="min-[1491px]:inline max-[1400px]:min-[1311px]:inline max-[1250px]:min-[1166px]:inline max-[1023px]:min-[947px]:inline max-[767px]:min-[425px]:inline hidden">{{ formatCurrency(cfInvOutflows) }}</span>
                    <span class="max-[1490px]:min-[1401px]:inline max-[1310px]:min-[1251px]:inline max-[1165px]:min-[1024px]:inline max-[946px]:min-[769px]:inline max-[424px]:inline hidden">{{ formatCurrencyAbbreviated(cfInvOutflows) }}</span>
                  </div>
                  <div class="text-gray-600 dark:text-gray-400 text-[10px] max-[1400px]:text-[9px] max-[1250px]:text-[8px] max-[767px]:min-[425px]:!text-[10px] max-[424px]:text-[7px] leading-tight -mt-0.5">Investment Outflows</div>
                </div>
                <div class="flex items-center justify-center text-gray-400 dark:text-gray-500 pt-0.5 max-[1400px]:pt-0 max-[767px]:min-[425px]:!pt-0.5 ml-0 mr-1 max-[1400px]:mr-0.5 max-[767px]:min-[425px]:!mr-1 max-[424px]:mr-0 text-base max-[1400px]:text-sm max-[1250px]:text-xs max-[767px]:min-[425px]:!text-base max-[424px]:text-[10px] flex-shrink-0">=</div>
                <div class="text-right flex-1 pr-2 max-[1550px]:pr-1.5 max-[1400px]:pr-1 max-[1250px]:pr-0.5 max-[767px]:min-[425px]:!pr-2 max-[424px]:pr-0">
                  <div class="text-gray-900 dark:text-gray-100 font-semibold text-lg max-[1400px]:text-base max-[1250px]:text-sm max-[767px]:min-[425px]:!text-lg max-[424px]:text-xs leading-tight">
                    <span class="min-[1491px]:inline max-[1400px]:min-[1311px]:inline max-[1250px]:min-[1166px]:inline max-[1023px]:min-[947px]:inline max-[767px]:min-[425px]:inline hidden">{{ formatCurrency(cfNetInvested) }}</span>
                    <span class="max-[1490px]:min-[1401px]:inline max-[1310px]:min-[1251px]:inline max-[1165px]:min-[1024px]:inline max-[946px]:min-[769px]:inline max-[424px]:inline hidden">{{ formatCurrencyAbbreviated(cfNetInvested) }}</span>
                  </div>
                  <div class="text-gray-600 dark:text-gray-400 text-[10px] max-[1400px]:text-[9px] max-[1250px]:text-[8px] max-[767px]:min-[425px]:!text-[10px] max-[424px]:text-[7px] leading-tight -mt-0.5">Net Invested</div>
                </div>
              </div>
            </div>

            <!-- Liquidity -->
            <div class="card p-4 max-[1400px]:p-3 max-[1250px]:p-2.5 max-[767px]:min-[425px]:!p-4 max-[424px]:p-2">
              <p class="text-[11px] font-semibold uppercase tracking-[0.14em] text-gray-500 dark:text-gray-400">Liquidity</p>
              <div class="mt-4 flex items-center text-sm max-[767px]:min-[425px]:!text-sm max-[424px]:text-xs">
                <!-- Left half: In Budget Accounts and Avg Monthly Expenses -->
                <div class="flex-1 flex flex-col gap-3 max-[1400px]:gap-2.5 max-[1250px]:gap-2 max-[767px]:min-[425px]:!gap-3 max-[424px]:gap-1.5 items-center">
                  <div class="text-right">
                    <div class="text-gray-900 dark:text-gray-100 font-semibold text-lg max-[1400px]:text-base max-[1250px]:text-sm max-[767px]:min-[425px]:!text-lg max-[424px]:text-xs leading-tight">
                      <span class="min-[1491px]:inline max-[1400px]:min-[1311px]:inline max-[1250px]:min-[1166px]:inline max-[1023px]:min-[947px]:inline max-[767px]:min-[425px]:inline hidden">{{ formatCurrency(onBudgetNow) }}</span>
                      <span class="max-[1490px]:min-[1401px]:inline max-[1310px]:min-[1251px]:inline max-[1165px]:min-[1024px]:inline max-[946px]:min-[769px]:inline max-[424px]:inline hidden">{{ formatCurrencyAbbreviated(onBudgetNow) }}</span>
                    </div>
                    <div class="text-gray-600 dark:text-gray-400 text-[10px] max-[1400px]:text-[9px] max-[1250px]:text-[8px] max-[767px]:min-[425px]:!text-[10px] max-[424px]:text-[7px] leading-tight -mt-0.5">In Budget Accounts</div>
                  </div>
                  <div class="h-px bg-gray-300 dark:bg-zinc-600 w-24 max-[1400px]:w-20 max-[1250px]:w-16 max-[767px]:min-[425px]:!w-24 max-[424px]:w-12"></div>
                  <div class="text-right">
                    <div class="text-gray-900 dark:text-gray-100 font-semibold text-lg max-[1400px]:text-base max-[1250px]:text-sm max-[767px]:min-[425px]:!text-lg max-[424px]:text-xs leading-tight">
                      <span class="min-[1491px]:inline max-[1400px]:min-[1311px]:inline max-[1250px]:min-[1166px]:inline max-[1023px]:min-[947px]:inline max-[767px]:min-[425px]:inline hidden">{{ formatCurrency(avgMonthlyExpenses) }}</span>
                      <span class="max-[1490px]:min-[1401px]:inline max-[1310px]:min-[1251px]:inline max-[1165px]:min-[1024px]:inline max-[946px]:min-[769px]:inline max-[424px]:inline hidden">{{ formatCurrencyAbbreviated(avgMonthlyExpenses) }}</span>
                    </div>
                    <div class="text-gray-600 dark:text-gray-400 text-[10px] max-[1400px]:text-[9px] max-[1250px]:text-[8px] max-[767px]:min-[425px]:!text-[10px] max-[424px]:text-[7px] leading-tight -mt-0.5">Ø Monthly Expenses</div>
                  </div>
                </div>
                <!-- Center: Equals sign -->
                <div class="flex items-center justify-center text-gray-400 dark:text-gray-500 text-base max-[1400px]:text-sm max-[1250px]:text-xs max-[767px]:min-[425px]:!text-base max-[424px]:text-[10px] mx-1 max-[1400px]:mx-0.5 max-[767px]:min-[425px]:!mx-1 max-[424px]:mx-0 flex-shrink-0">=</div>
                <!-- Right half: Months Remaining -->
                <div class="flex-1 text-center">
                  <div class="text-3xl max-[1400px]:text-2xl max-[1250px]:text-xl max-[767px]:min-[425px]:!text-3xl max-[424px]:text-lg font-semibold text-[#2BCBBA] dark:text-[#2BCBBA] leading-tight">{{ monthsRemaining.toFixed(2) }}</div>
                  <div class="text-gray-600 dark:text-gray-400 text-xs max-[1400px]:text-[10px] max-[1250px]:text-[9px] max-[767px]:min-[425px]:!text-xs max-[424px]:text-[8px] font-normal leading-tight -mt-0.5 px-6 max-[1400px]:px-4 max-[1250px]:px-2 max-[767px]:min-[425px]:!px-6 max-[424px]:px-1 max-w-[180px] max-[1400px]:max-w-[160px] max-[1250px]:max-w-[140px] max-[767px]:min-[425px]:!max-w-[180px] max-[424px]:max-w-[120px] mx-auto">Months Remaining in Budget Accounts</div>
                </div>
              </div>
            </div>

            <!-- TIA Gauge -->
            <div class="card p-4">
              <div class="flex items-center justify-between mb-2">
                <p class="text-[11px] font-semibold uppercase tracking-[0.14em] text-gray-500 dark:text-gray-400">TIA</p>
                <div class="relative group">
                  <svg class="w-4 h-4 text-gray-400 dark:text-gray-500 cursor-help" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  <div class="absolute right-0 z-10 mt-1 w-64 p-2 rounded bg-gray-900 dark:bg-zinc-800 text-white text-xs shadow-lg opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none">
                    Ø Time money spends in your budget accounts before being spent. (FIFO)
                  </div>
                </div>
              </div>
              <div class="-mx-2 -mb-2 mt-4">
                <TiaGauge :value="tiaDays" />
              </div>
            </div>
            </div>

            <!-- Inflows & Outflows chart with sidebar -->
            <div class="grid grid-cols-1 md:grid-cols-[1fr,320px] gap-6 mt-4">
              <div class="card p-4">
                <div class="flex items-center justify-end mb-2">
                  <div class="flex items-center gap-4">
                    <div class="flex items-center gap-1.5">
                      <div class="w-3 h-3 rounded-sm" style="background-color: #45AAF2;"></div>
                      <span class="text-xs text-gray-600 dark:text-gray-400">Inflows</span>
                    </div>
                    <div class="flex items-center gap-1.5">
                      <div class="w-3 h-3 rounded-sm" style="background-color: #FC5C65;"></div>
                      <span class="text-xs text-gray-600 dark:text-gray-400">Outflows</span>
                    </div>
                  </div>
                </div>
                <CashflowBars :labels="cfLabels" :dates="cfBuckets.map(b => b.date)" :inflows="cfBarInflows" :outflows="cfBarOutflows" :format-currency="formatCurrency" :is-daily="cfIsDaily" />
              </div>
              <div class="card p-4 max-[765px]:mb-3">
                <div class="space-y-1 text-sm">
                  <!-- 1M range: Show Net Income (total) and Daily Expenses only -->
                  <template v-if="showNetIncomeTotal">
                    <div class="text-right mb-3">
                      <div class="text-4xl font-semibold text-gray-900 dark:text-gray-100">{{ formatCurrency(cfNetIncomeTotal) }}</div>
                      <div class="text-gray-600 dark:text-gray-400 text-xs mt-0.5 mb-4">Discretionary Income</div>
                    </div>
                    <div class="flex items-center justify-between"><span class="text-gray-600 dark:text-gray-400 text-xs">Ø Daily Expenses</span><span class="font-bold text-2xl text-[#FC5C65] dark:text-[#FC5C65]">{{ formatCurrency(cfAvgOut) }}</span></div>
                  </template>

                  <!-- 3M+ ranges: Show Monthly Averages -->
                  <template v-else-if="showMonthlyAverages">
                    <div class="text-right mb-3">
                      <div class="text-4xl font-semibold text-gray-900 dark:text-gray-100">{{ formatCurrency(cfMonthlyAvgNet) }}</div>
                      <div class="text-gray-600 dark:text-gray-400 text-xs mt-0.5 mb-4">Ø Monthly Discretionary Income</div>
                    </div>
                    <div class="flex items-center justify-between"><span class="text-gray-600 dark:text-gray-400 text-xs">Ø Monthly Income</span><span class="font-bold text-2xl text-[#45AAF2] dark:text-[#45AAF2]">{{ formatCurrency(cfMonthlyAvgIn) }}</span></div>
                    <div class="flex items-center justify-between"><span class="text-gray-600 dark:text-gray-400 text-xs">Ø Monthly Expenses</span><span class="font-bold text-2xl text-[#FC5C65] dark:text-[#FC5C65]">{{ formatCurrency(cfMonthlyAvgOut) }}</span></div>
                  </template>
                </div>
                <div class="mt-10">
                  <div class="px-2 pb-2 mb-1">
                    <div class="grid grid-cols-[1fr_auto] items-center text-xs text-gray-500 dark:text-gray-400">
                      <span class="pl-8">Month</span>
                      <span class="text-right">Discretionary Income</span>
                    </div>
                    <div class="mt-2 h-px w-full bg-gray-300 dark:bg-zinc-700/80"></div>
                  </div>
                  <div class="space-y-3 max-h-[320px] overflow-auto pr-1">
                    <div 
                      v-for="row in cfMonthlyRows" 
                      :key="row.label" 
                      class="bg-[#E8E8E8] dark:bg-[#171717] rounded-lg p-3 transition-colors monthly-row"
                    >
                      <div class="grid grid-cols-[1fr_auto] gap-3">
                        <!-- Left Column -->
                        <div class="flex flex-col">
                          <div class="text-base font-semibold text-gray-800 dark:text-gray-200">{{ row.label }}</div>
                          <div class="text-xs text-gray-500 dark:text-gray-400 mt-1">Inflows</div>
                          <div class="text-xs text-gray-500 dark:text-gray-400">Outflows</div>
                        </div>
                        <!-- Right Column -->
                        <div class="flex flex-col items-end text-right">
                          <div class="text-base font-semibold text-gray-800 dark:text-gray-200 flex items-center gap-1">
                            {{ formatCurrency(row.net) }}
                            <svg 
                              v-if="row.delta >= 0"
                              class="w-3 h-2.5 inline-block text-[#2BCBBA] dark:text-[#2BCBBA]"
                              viewBox="0 0 12 8" 
                              fill="currentColor"
                            >
                              <path d="M6 0 L12 8 L0 8 Z"/>
                            </svg>
                            <svg 
                              v-else
                              class="w-3 h-2.5 inline-block text-[#FC5C65] dark:text-[#FC5C65]"
                              viewBox="0 0 12 8" 
                              fill="currentColor"
                            >
                              <path d="M6 8 L12 0 L0 0 Z"/>
                            </svg>
                          </div>
                          <div class="text-xs text-gray-800 dark:text-gray-200 mt-1">+ {{ formatCurrency(row.in) }}</div>
                          <div class="text-xs text-gray-800 dark:text-gray-200">- {{ formatCurrency(row.out) }}</div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </template>
        </div>

        <div v-else-if="tab.id === 'achievements'" class="text-gray-800 dark:text-gray-200 font-montserrat">
          <!-- Filters -->
          <div class="flex items-center justify-between mb-6">
            <button
              type="button"
              @click="achievementsStarredOnly = !achievementsStarredOnly"
              class="sidebar-item basic3d-light dark:basic3d-dark dashboard-control text-xs py-1.5 px-3 inline-flex items-center gap-2"
              :class="achievementsStarredOnly ? 'statistics-tab-active' : ''"
            >
              <svg class="w-3.5 h-3.5" :fill="achievementsStarredOnly ? 'currentColor' : 'none'" stroke="currentColor" stroke-width="1.75" viewBox="0 0 24 24">
                <path d="M12 2l2.91 5.88L21 9.27l-4.5 4.38 1.09 6.35L12 17.5l-5.59 2.5L7.5 13.65 3 9.27l6.09-1.39L12 2z" stroke-linejoin="round" stroke-linecap="round" />
              </svg>
              <span>{{ achievementsStarredOnly ? 'Starred Only' : 'Show Starred' }}</span>
            </button>

            <div class="w-[150px] [&>div]:!w-full [&>div>button]:!w-full">
              <Select3D
                :model-value="achievementsFilter"
                :options="[
                  { label: 'All Achievements', value: 'all' },
                  { label: 'Achieved', value: 'achieved' },
                  { label: 'In Progress', value: 'in_progress' },
                  { label: 'Locked', value: 'not_available' }
                ]"
                @update:model-value="(v) => achievementsFilter = v"
              />
            </div>
          </div>

          <!-- Loading state -->
          <div v-if="achievementsLoading" class="text-center py-12">
            <div class="inline-block animate-spin rounded-full h-8 w-8 border-4 border-gray-200 dark:border-zinc-700 border-t-indigo-600 dark:border-t-indigo-400"></div>
            <p class="mt-2 text-sm text-gray-500 dark:text-gray-400">Loading achievements...</p>
          </div>

          <!-- Empty state -->
          <div v-else-if="filteredAchievements.length === 0" class="text-center py-12">
            <p class="text-gray-500 dark:text-gray-400">No achievements match your filters.</p>
          </div>

          <!-- Achievement cards grid -->
          <div v-else class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-2 xl:grid-cols-3 gap-10">
            <AchievementCard
              v-for="achievement in filteredAchievements"
              :key="achievement.id"
              :achievement-id="achievement.id"
              :name="achievement.name"
              :description="achievement.description"
              :icon="achievement.icon"
              :is-unlocked="achievement.is_unlocked"
              :is-starred="achievement.is_starred"
              :progress="achievement.progress"
              :percentage-unlocked="achievement.percentage_unlocked"
              :unlocked-at="achievement.unlocked_at"
              :prerequisite-achievement-id="getPrerequisiteAchievementId(achievement)"
              :prerequisite-progress="getPrerequisiteProgress(achievement)"
              @toggle-star="toggleAchievementStar(achievement.id)"
              @scroll-to-achievement="scrollToAchievement"
            />
          </div>
        </div>
      </div>
    </section>

    <!-- Asset Detail Modal -->
    <AssetDetailModal
      v-if="showAssetDetailModal && selectedAssetId"
      :account-id="selectedAssetId"
      @close="closeAssetDetail"
    />
  </div>

</template>

<script setup lang="ts">
import { ref, shallowRef, computed, onMounted, onActivated, onDeactivated, onBeforeUnmount, watch, nextTick } from 'vue'
import { setupMobileTooltipDismiss } from '@/utils/mobileTooltip'
import NetWorthChart from '@/components/NetWorthChart.vue'
import NetWorthRealtimeChart from '@/components/NetWorthRealtimeChart.vue'
import NetWorthSidebar from '@/components/NetWorthSidebar.vue'
import { useNetWorth, type NetWorthRange } from '@/composables/useNetWorth'
import { useNetWorthRealtime, resetNetWorthRealtime } from '@/composables/useNetWorthRealtime'
import type { RealtimeRange } from '@/utils/timeRanges'
import { useRealtimeStore } from '@/stores/realtime'
import { storeToRefs } from 'pinia'
import PortfolioRealtimeChart from '@/components/PortfolioRealtimeChart.vue'
import SpendingTrendsChart from '@/components/SpendingTrendsChart.vue'
import { useSpending, type SpendingRange } from '@/composables/useSpending'
import DonutChart from '@/components/DonutChart.vue'
import Select3D from '@/components/Select3D.vue'
import AnimatedNumber from '@/components/AnimatedNumber.vue'
import { usePortfolioMetrics } from '@/composables/usePortfolioMetrics'
import PerformanceChart from '@/components/PerformanceChart.vue'
import PortfolioAssetsSidebar from '@/components/PortfolioAssetsSidebar.vue'
import AssetDetailModal from '@/components/AssetDetailModal.vue'
import RiskGauge from '@/components/RiskGauge.vue'
import { useAccounts } from '@/composables/useAccounts'
import SpendingTrendsSidebar from '@/components/SpendingTrendsSidebar.vue'
import TiaGauge from '@/components/TiaGauge.vue'
import { useCashflow, type CashflowRange } from '@/composables/useCashflow'
import CashflowBars from '@/components/CashflowBars.vue'
import SankeyChart from '@/components/SankeyChart.vue'
import { supabase } from '@/supabase/client'
import { supabaseRequest } from '@/supabase/request'
import { encryption, type EncryptableField } from '@/utils/encryption'
import { Bar } from 'vue-chartjs'
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  BarElement,
  Tooltip,
  type Plugin
} from 'chart.js'

ChartJS.register(CategoryScale, LinearScale, BarElement, Tooltip)
import type { Transaction } from '@/types'
import { useBudgetCategories } from '@/composables/useBudgetCategories'
import AchievementCard from '@/components/AchievementCard.vue'
import { useAchievements, type AchievementFilter } from '@/composables/useAchievements'
import { useAuthStore } from '@/stores/auth'
import { useTransactionsStore } from '@/stores/transactions'
import { UI_DELAYS, REFRESH, CACHE_TTL } from '@/constants'

type TabId = 'overview' | 'spending' | 'networth' | 'portfolio' | 'cashflow' | 'achievements'

interface Tab {
  id: TabId
  label: string
}

const tabs: Tab[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'spending', label: 'Spending' },
  { id: 'networth', label: 'Net Worth' },
  { id: 'portfolio', label: 'Portfolio' },
  { id: 'cashflow', label: 'Cashflow' },
  { id: 'achievements', label: 'Achievements' }
]

const activeTab = ref<TabId>('overview')

// Scroll fade state for statistics nav menu
const statisticsNav = ref<HTMLElement | null>(null)
const showStatisticsLeftFade = ref(false)
const showStatisticsRightFade = ref(false)

const updateStatisticsScrollState = () => {
  if (!statisticsNav.value) return

  const { scrollLeft, scrollWidth, clientWidth } = statisticsNav.value
  const isScrollable = scrollWidth > clientWidth
  // Use a small threshold (1px) to account for rounding and sub-pixel rendering
  const threshold = 1

  // Show left fade if scrolled right (with threshold)
  showStatisticsLeftFade.value = isScrollable && scrollLeft > threshold

  // Show right fade if there's more content to scroll (with threshold)
  showStatisticsRightFade.value = isScrollable && (scrollLeft + clientWidth) < (scrollWidth - threshold)
}

// Helper to scroll tab button into view and change active tab
const setActiveTab = (tabId: TabId, event: MouseEvent) => {
  const button = event.currentTarget as HTMLElement
  if (button && statisticsNav.value) {
    const container = statisticsNav.value
    const containerRect = container.getBoundingClientRect()
    const buttonRect = button.getBoundingClientRect()

    // Check if button is fully visible
    const isFullyVisible =
      buttonRect.left >= containerRect.left &&
      buttonRect.right <= containerRect.right

    if (!isFullyVisible) {
      button.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' })
    }
  }
  activeTab.value = tabId
}

// Net Worth state
const {
  initializeNetWorth,
  buildSeries,
  sidebarRowsAll,
  getChangeVsPrev,
  liveAssets,
  liveDebts,
  liveNetWorth,
  formatCurrency
} = useNetWorth()

// Portfolio state - SINGLE SHARED INSTANCE for both Overview and Portfolio tabs
const portfolio = usePortfolioMetrics()
const {
  monthlyPerformance,
  refresh: refreshPortfolio,
  refreshCurrentMonthQuick,
  sidebarGroups: portfolioSidebarGroups,
  aum: portfolioAum,
  isFresh: isPortfolioFresh,
  dispose: disposeOverviewPortfolio
} = portfolio

// Spending state for overview modules (single shared instance)
const spending = useSpending()

const selectedRange = ref<NetWorthRange>('3m')
const chartPoints = computed(() => buildSeries(selectedRange.value))

const sidebarRows = computed(() => sidebarRowsAll.value)
const sidebarChanges = computed(() => sidebarRows.value.map((_, i) => getChangeVsPrev(sidebarRows.value, i)))

const handleRangeChange = (r: NetWorthRange) => { selectedRange.value = r }

// Refresh overview/portfolio once after local midnight to avoid day-boundary cache drift
let dayRolloverTimer: number | null = null
function scheduleDayRolloverRefresh() {
  if (dayRolloverTimer !== null) window.clearTimeout(dayRolloverTimer)

  const now = new Date()
  const next = new Date(now)
  // Trigger a few seconds after midnight local time
  next.setHours(24, 0, 5, 0)
  const delay = Math.max(1000, next.getTime() - now.getTime())

  dayRolloverTimer = window.setTimeout(async () => {
    resetNetWorthRealtime()
    await refreshPortfolio()
    await refreshOverview()
    scheduleDayRolloverRefresh()
  }, delay)
}

onMounted(async () => {
  await initializeNetWorth()

  // Initialize BroadcastChannel for cross-tab chart refresh coordination
  try {
    chartRefreshBC = new BroadcastChannel('finzen-chart-refresh')
    chartRefreshBC.onmessage = (event) => {
      if (event.data.type === 'chart-refreshed') {
        // Another tab just refreshed charts, update our last refresh time
        lastChartBroadcastRefreshTime = Math.max(lastChartBroadcastRefreshTime, event.data.timestamp)
      }
    }
  } catch (e) {
    console.warn('[Charts] BroadcastChannel not supported:', e)
  }

  // Listen for main balance updates from App.vue to avoid redundant chart refreshes
  try {
    mainRefreshBC = new BroadcastChannel('finzen-refresh')
    mainRefreshBC.onmessage = (event) => {
      if (event.data.type === 'balance-update') {
        // Main app refreshed balances, update our timestamp
        lastChartBroadcastRefreshTime = Math.max(lastChartBroadcastRefreshTime, event.data.timestamp)
      }
    }
  } catch (e) {
    console.warn('[Charts] Main refresh BroadcastChannel not supported:', e)
  }

  // Listen for transaction changes to invalidate cashflow data cache
  try {
    const transactionBC = new BroadcastChannel('transactions-bc')
    transactionBC.onmessage = (event) => {
      const { type } = event.data || {}
      // Listen for all transaction mutation events (insert, update, delete, and their confirmations)
      if (type === 'insert' || type === 'update' || type === 'delete' ||
          type === 'confirm' || type === 'confirmUpdate' || type === 'confirmDelete') {
        // Transaction changed - clear cashflow transaction cache so it reloads
        cfAllTxAll.value = []
        lastLoadedFrom = null
        lastLoadedTo = null
        // If currently on cashflow tab, reload data
        if (activeTab.value === 'cashflow') {
          void ensureAllTxLoaded(true)
          void refreshTia()
          void fetchMonthlySummary()
        }
      }
    }
  } catch (e) {
    console.warn('[Charts] Transaction BroadcastChannel not supported:', e)
  }

  // Set up visibility detection
  document.addEventListener('visibilitychange', handleChartVisibilityChange)
  isChartTabVisible = document.visibilityState === 'visible'

  // Ensure monthly overview/returns refresh when the local date rolls over
  scheduleDayRolloverRefresh()
  
  // Initialize statistics nav scroll fade state
  setTimeout(() => {
    updateStatisticsScrollState()
    
    // Watch for resize events
    window.addEventListener('resize', updateStatisticsScrollState)
    
    // Use ResizeObserver to detect when nav size changes
    if (statisticsNav.value) {
      const resizeObserver = new ResizeObserver(() => {
        updateStatisticsScrollState()
      })
      resizeObserver.observe(statisticsNav.value)
      
      // Store observer for cleanup
      ;(statisticsNav.value as any).__resizeObserver = resizeObserver
    }
  }, 100)
})
// When returning to this view (kept alive), refresh visible tab content
onActivated(async () => {
  try {
    // Only refresh if data is stale (>5 minutes old) or missing
    const isStale = !overviewLastRefreshTime.value || (Date.now() - overviewLastRefreshTime.value > CACHE_TTL.MONTHLY_DATA)

    if (activeTab.value === 'overview') {
      if (isStale) {
        await refreshOverview()
      } else {
        // Data is fresh, but charts may need recreation (e.g., mini net worth chart)
        void updateMiniNetWorthChart()
      }
    } else if (activeTab.value === 'spending') {
      await initializeSpending()
      await refreshTags()
    }
  } catch {}
})
// When navigating away from this view (kept alive), dispose portfolio timers to prevent background computation
onDeactivated(() => {
  disposeOverviewPortfolio()
  disposePortfolioTab()
})
// Net worth sub tabs
type NetworthSubTab = 'performance' | 'realtime' | 'composition'
const networthActive = ref<NetworthSubTab>('performance')

// Real-time state
const { buildSeries: buildRt } = useNetWorthRealtime()
const realtimeStore = useRealtimeStore()
let rtRange = ref<RealtimeRange>('1D')
// Use shallowRef for chart data arrays - we always replace entirely, no deep reactivity needed
const rtLabels = shallowRef<string[]>([])
const rtValues = shallowRef<(number | null)[]>([])
const rtBaselineValue = ref<number | null>(null)
let rtTimer: number | null = null

// Visibility detection for pausing chart updates when tab is hidden
let chartRefreshBC: BroadcastChannel | null = null
let mainRefreshBC: BroadcastChannel | null = null
let lastChartBroadcastRefreshTime = 0
let isChartTabVisible = true

// Shared coordination to prevent redundant chart refreshes
// When switching between Net Worth and Portfolio tabs, avoid duplicate data fetches
const lastChartRefreshTime = ref<number>(0)

// Immediately align last realtime point to live net worth on valuation changes
watch(liveNetWorth, (v) => {
  if (rtValues.value.length > 0) {
    const next = rtValues.value.slice()
    next[next.length - 1] = Number(v || 0)
    rtValues.value = next
  }
})

// Watch for cache invalidation (global refresh) and reload chart data
// This ensures charts update when sidebar refresh completes
const { _cacheVersion } = storeToRefs(realtimeStore)
watch(_cacheVersion, async () => {
  // Only refresh visible charts to avoid unnecessary work
  if (activeTab.value === 'networth' && networthActive.value === 'realtime') {
    await refreshRt()
  } else if (activeTab.value === 'portfolio' && portfolioActive.value === 'realtime') {
    await refreshPortfolioRt()
  } else if (activeTab.value === 'overview') {
    // Sync overview metrics with live portfolio data to prevent desync
    // Use monthlyPerformance as single source of truth to avoid race conditions
    // where monthlyPnlByClass could show stale values before metricsState is populated
    if (isCurrentMonth.value && !isInvestmentPLLoading.value) {
      // Get current month's P/L from monthlyPerformance (computed by portfolio composable)
      const normalizedMonth = new Date(Date.UTC(
        overviewMonth.value.getFullYear(),
        overviewMonth.value.getMonth(),
        1
      ))
      const monthKey = normalizedMonth.toISOString()
      const monthData = monthlyPerformance.value.find(m => m.monthKey === monthKey)

      if (monthData && monthData.pnl !== undefined) {
        overviewInvestmentGains.value = monthData.pnl
      }

      // Update assets/debts from live values
      overviewAssets.value = Number(liveAssets.value || 0)
      overviewDebts.value = Number(liveDebts.value || 0)

      // Adjust chart baseline for consistency
      adjustChartBaseline()
    }

    // Update investment returns chart and mini net worth chart
    await updateOverviewInvestments()
    void updateMiniNetWorthChart()
  }
})

// Handle visibility changes (tab hidden/shown)
const handleChartVisibilityChange = async () => {
  const wasVisible = isChartTabVisible
  isChartTabVisible = document.visibilityState === 'visible'

  if (!wasVisible && isChartTabVisible) {
    // Tab just became visible
    const now = Date.now()
    const timeSinceLastRefresh = now - lastChartBroadcastRefreshTime

    // Only refresh if cooldown has passed
    if (timeSinceLastRefresh >= REFRESH.COOLDOWN) {
      // Refresh the active chart
      if (activeTab.value === 'networth' && networthActive.value === 'realtime') {
        await refreshRt()
      } else if (activeTab.value === 'portfolio' && portfolioActive.value === 'realtime') {
        await refreshPortfolioRt()
      }
    }

    // Resume timers
    if (activeTab.value === 'networth' && networthActive.value === 'realtime') {
      scheduleRtRefresh()
    } else if (activeTab.value === 'portfolio' && portfolioActive.value === 'realtime') {
      schedulePortfolioRtRefresh()
    }
  }
  // If tab became hidden, timers won't reschedule (but in-flight requests continue)
}

const scheduleRtRefresh = () => {
  if (rtTimer !== null) window.clearTimeout(rtTimer)

  // Don't schedule if tab is hidden
  if (!isChartTabVisible) {
    return
  }

  // Granular update intervals synced with data resolution
  let delay: number
  switch (rtRange.value) {
    case '1H':
      delay = 60000 // 1 minute (minute data)
      break
    case '1D':
      delay = 600000 // 10 minutes (10-min data)
      break
    case '1W':
    case '1M':
      delay = 3600000 // 1 hour (hourly data)
      break
    default:
      delay = 1800000 // 30 minutes (daily data)
  }

  rtTimer = window.setTimeout(async () => {
    // Check visibility again before refreshing (in case tab became hidden)
    if (document.visibilityState === 'visible') {
      await refreshRt()
      scheduleRtRefresh()
    }
  }, delay)
}
// Map display labels to internal range values
const mapDisplayToInternal = (display: string): RealtimeRange => {
  if (display === '24H') return '1D'
  if (display === 'All') return 'All-time'
  return display as RealtimeRange
}

const mapInternalToDisplay = (internal: RealtimeRange): '1H' | '24H' | '1W' | '1M' | '3M' | '6M' | '1Y' | 'All' => {
  if (internal === '1D') return '24H'
  if (internal === 'All-time') return 'All'
  return internal as '1H' | '24H' | '1W' | '1M' | '3M' | '6M' | '1Y' | 'All'
}

const handleRtRangeChange = async (v: string) => {
  const internalRange = mapDisplayToInternal(v)
  rtRange.value = internalRange
  if (rtTimer !== null) {
    window.clearTimeout(rtTimer)
    rtTimer = null
  }
  await refreshRt()
  scheduleRtRefresh()
}
// Real-time change metrics for selected timeframe
let rtHoverIndex = ref<number | null>(null)
const rtFirstValue = computed<number | null>(() => {
  // Use captured baseline from refresh (first value in current window)
  if (typeof rtBaselineValue.value === 'number' && isFinite(rtBaselineValue.value)) {
    return rtBaselineValue.value
  }
  // Fallback: find first valid value in array
  for (const v of rtValues.value) {
    if (typeof v === 'number' && isFinite(v)) return Number(v)
  }
  return null
})
// Baseline for sidebar: use the same as the chart series (first non-null point in the 24H window)
const rtBaselineForSidebar = computed<number | null>(() => rtFirstValue.value)
const refreshRt = async () => {
  // Coordinate with portfolio chart: skip if another chart refreshed recently
  const now = Date.now()
  const timeSinceLastRefresh = now - lastChartRefreshTime.value
  if (timeSinceLastRefresh < REFRESH.MIN_CHART_INTERVAL) {
    // Too soon - use cached data only (check NEW cache first, then legacy)
    let cached = realtimeStore.getNetWorthSeries(rtRange.value)
    if (!cached || cached.labels.length === 0) {
      cached = realtimeStore.getSeriesLegacy(rtRange.value)
    }
    
    if (cached && cached.labels.length > 0) {
      rtLabels.value = cached.labels
      rtValues.value = cached.values
      // IMPORTANT: Update baseline even when using cached data to ensure change indicator is correct
      let baseline: number | null = null
      for (let i = 0; i < rtValues.value.length; i++) {
        const v = rtValues.value[i]
        if (typeof v === 'number' && isFinite(v)) {
          baseline = v
          break
        }
      }
      rtBaselineValue.value = baseline
      return
    }
    // No cache - fall through to refresh
  }

  // Warm with cached series if present (check NEW cache first, then legacy)
  let cached = realtimeStore.getNetWorthSeries(rtRange.value)
  if (cached && cached.labels.length > 0) {
    rtLabels.value = cached.labels
    rtValues.value = cached.values
  } else {
    // Fallback to legacy cache
    const legacyCached = realtimeStore.getSeriesLegacy(rtRange.value)
    if (legacyCached && legacyCached.labels.length > 0) {
      rtLabels.value = legacyCached.labels
      rtValues.value = legacyCached.values
    }
  }

  const pts = await buildRt(rtRange.value)
  
  rtLabels.value = pts.map(p => p.t)
  rtValues.value = pts.map(p => (p.v === null ? null : p.v))
  // Align the last point with live net worth to avoid drift due to pricing/FX timing
  if (rtValues.value.length > 0) {
    rtValues.value[rtValues.value.length - 1] = Number(liveNetWorth.value || 0)
  }
  // Capture baseline: first valid value in the current window (for change calculations)
  let baseline: number | null = null
  for (let i = 0; i < rtValues.value.length; i++) {
    const v = rtValues.value[i]
    if (typeof v === 'number' && isFinite(v)) {
      baseline = v
      break
    }
  }
  rtBaselineValue.value = baseline
  // Persist
  realtimeStore.setSeriesLegacy(rtRange.value, rtLabels.value, rtValues.value)

  // Update coordination timestamp
  lastChartRefreshTime.value = Date.now()
  lastChartBroadcastRefreshTime = Date.now()

  // Broadcast to other tabs that chart refreshed
  if (chartRefreshBC) {
    chartRefreshBC.postMessage({ type: 'chart-refreshed', timestamp: lastChartBroadcastRefreshTime })
  }
}
watch(networthActive, async (v) => {
  if (v === 'realtime') {
    await refreshRt()
    scheduleRtRefresh()
  } else if (rtTimer !== null) {
    window.clearTimeout(rtTimer)
    rtTimer = null
  }
})
// NOTE: All cleanup is consolidated in a single onBeforeUnmount at the end of this file
// to prevent memory leaks from fragmented cleanup

// Composition data (Net Worth: all accounts)
// Note: DonutChart expects SpendingRange, but this chart has show-range=false so range doesn't display
let nwCompRange = ref<SpendingRange>('this_month')
const { accounts, accountsByCategory, accountTypes, getAccountTypeName, userPrimaryCurrency, pricesRefreshing, getCurrencySymbol } = useAccounts()
type NetWorthGrouping = 'grouped' | 'expanded'
const nwGrouping = ref<NetWorthGrouping>('expanded')
const nwCompLabels = computed(() => {
  const sums = new Map<string, number>()
  const accs = accounts.value || []
  const add = (label: string, amount: number) => sums.set(label, (sums.get(label) || 0) + amount)
  let investmentsTotal = 0
  for (const a of accs) {
    const t = accountTypes.value.find(tt => tt.id === a.account_type_id)
    const cat = t?.category || a.account_type?.category
    const v = Number(a.current_balance_fiat || 0)
    if (!cat) continue
    if (cat === 'on_budget') {
      add('On-Budget', v)
    } else if (cat === 'off_budget_main_currency') {
      add('Off-Budget', v)
    } else if (['stocks','crypto','commodities','forex'].includes(cat)) {
      if (nwGrouping.value === 'grouped') {
        investmentsTotal += v
      } else {
        let label = ''
        if (cat === 'stocks') label = String(a.asset_symbol || '').toUpperCase()
        else if (cat === 'crypto') label = String(a.asset_symbol || a.currency_code || '').toUpperCase()
        else if (cat === 'commodities') {
          const code = String(a.currency_code || '').toUpperCase()
          const friendly: Record<string, string> = { XAU: 'Gold', XAG: 'Silver', XPT: 'Platinum', XPD: 'Palladium' }
          label = friendly[code] || code || 'Commodity'
        } else if (cat === 'forex') label = String(a.currency_code || '').toUpperCase()
        if (!label) label = getAccountTypeName(a.account_type_id)
        add(label, v)
      }
    }
  }
  if (nwGrouping.value === 'grouped') {
    if (investmentsTotal !== 0) add('Investments', investmentsTotal)
    // Keep stable order: sort by amount desc
    return Array.from(sums.entries()).sort((a, b) => b[1] - a[1]).map(([label]) => label)
  }
  return Array.from(sums.entries()).sort((a, b) => b[1] - a[1]).map(([label]) => label)
})
const nwCompValues = computed(() => {
  const map = new Map<string, number>()
  const accs = accounts.value || []
  let investmentsTotal = 0
  const add = (label: string, amount: number) => map.set(label, (map.get(label) || 0) + amount)
  for (const a of accs) {
    const t = accountTypes.value.find(tt => tt.id === a.account_type_id)
    const cat = t?.category || a.account_type?.category
    const v = Number(a.current_balance_fiat || 0)
    if (!cat) continue
    if (cat === 'on_budget') {
      add('On-Budget', v)
    } else if (cat === 'off_budget_main_currency') {
      add('Off-Budget', v)
    } else if (['stocks','crypto','commodities','forex'].includes(cat)) {
      if (nwGrouping.value === 'grouped') {
        investmentsTotal += v
      } else {
        let label = ''
        if (cat === 'stocks') label = String(a.asset_symbol || '').toUpperCase()
        else if (cat === 'crypto') label = String(a.asset_symbol || a.currency_code || '').toUpperCase()
        else if (cat === 'commodities') {
          const code = String(a.currency_code || '').toUpperCase()
          const friendly: Record<string, string> = { XAU: 'Gold', XAG: 'Silver', XPT: 'Platinum', XPD: 'Palladium' }
          label = friendly[code] || code || 'Commodity'
        } else if (cat === 'forex') label = String(a.currency_code || '').toUpperCase()
        if (!label) label = getAccountTypeName(a.account_type_id)
        add(label, v)
      }
    }
  }
  if (nwGrouping.value === 'grouped') {
    if (investmentsTotal !== 0) add('Investments', investmentsTotal)
  }
  const labels = nwCompLabels.value
  return labels.map(l => map.get(l) || 0)
})
// Shared palette (order alternates warm/cool to avoid adjacent similar hues)
const sharedPalette = [
  '#fc5c65', '#45aaf2', '#f7b731', '#8854d0', '#26de81',
  '#fd9644', '#2d98da', '#a55eea', '#20bf6b', '#fa8231',
  '#4b7bec', '#fed330', '#2bcbba', '#eb3b5a', '#4b6584',
  '#0fb9b1', '#a5b1c2', '#778ca3', '#d1d8e0', '#3867d6'
]

// Map stock ticker -> full name for sidebar display
const stockTickerToName = computed(() => {
  const map = new Map<string, string>()
  for (const a of accounts.value || []) {
    if (a.account_type_id === 'stocks' && a.asset_symbol && a.asset_name) {
      map.set(String(a.asset_symbol).toUpperCase(), a.asset_name)
    }
  }
  return map
})
// Reverse map: full name -> ticker (for toggle/hover back-mapping)
const stockNameToTicker = computed(() => {
  const map = new Map<string, string>()
  for (const a of accounts.value || []) {
    if (a.account_type_id === 'stocks' && a.asset_symbol && a.asset_name) {
      map.set(a.asset_name, String(a.asset_symbol).toUpperCase())
    }
  }
  return map
})

// Aggregation helper: groups items < threshold into "Other"
type AggregatedData = {
  chartLabels: string[]
  chartValues: number[]
  chartColors: string[]
  legendItems: { label: string; amount: number; color: string }[]
  otherItems: { label: string; amount: number; color: string }[]
  otherTotal: number
  otherColor: string
  labelToChartLabel: Map<string, string>  // maps original labels to chart labels (or "Other")
}

const aggregateSlices = (
  labels: string[],
  values: number[],
  colors: string[],
  disabled: Set<string>,
  threshold = 0.015
): AggregatedData => {
  const items = labels.map((label, i) => ({
    label,
    value: Number(values[i] || 0),
    color: colors[i] || sharedPalette[i % sharedPalette.length]
  }))

  // Enabled + non-zero for chart calculations
  const enabled = items.filter(it => !disabled.has(it.label) && it.value > 0)
  const total = enabled.reduce((sum, it) => sum + it.value, 0)

  const labelToChartLabel = new Map<string, string>()

  if (!total) {
    items.forEach(it => labelToChartLabel.set(it.label, it.label))
    return {
      chartLabels: [],
      chartValues: [],
      chartColors: [],
      legendItems: items.map(it => ({ label: it.label, amount: it.value, color: it.color })),
      otherItems: [],
      otherTotal: 0,
      otherColor: sharedPalette[0],
      labelToChartLabel
    }
  }

  const small: typeof enabled = []
  const large: typeof enabled = []
  enabled.forEach(it => {
    if (it.value / total < threshold) small.push(it)
    else large.push(it)
  })

  // Only group into "Other" if there is more than one small item
  const shouldGroup = small.length > 1
  const otherColor = sharedPalette[large.length % sharedPalette.length]
  const otherTotal = shouldGroup ? small.reduce((sum, it) => sum + it.value, 0) : 0

  let chartLabels: string[] = []
  let chartValues: number[] = []
  let chartColors: string[] = []

  if (shouldGroup) {
    chartLabels = [...large.map(it => it.label), 'Other']
    chartValues = [...large.map(it => it.value), otherTotal]
    chartColors = [...large.map(it => it.color), otherColor]
  } else {
    // Treat all items individually (no Other)
    const combined = [...large, ...small]
    chartLabels = combined.map(it => it.label)
    chartValues = combined.map(it => it.value)
    chartColors = combined.map(it => it.color)
  }

  // Build labelToChartLabel map
  items.forEach(it => {
    const isSmall = shouldGroup && small.some(s => s.label === it.label)
    labelToChartLabel.set(it.label, isSmall ? 'Other' : it.label)
  })
  if (shouldGroup) {
    labelToChartLabel.set('Other', 'Other')
  }

  // Legend items: large items keep their own color; small items take the "Other" color when grouped
  const legendItems = items.map(it => {
    const isSmall = shouldGroup && small.some(s => s.label === it.label)
    return { label: it.label, amount: it.value, color: isSmall ? otherColor : it.color }
  })

  // Other items for collapsible section (sorted by value descending)
  const otherItems = shouldGroup
    ? small.map(it => ({ label: it.label, amount: it.value, color: otherColor }))
      .sort((a, b) => b.amount - a.amount)
    : []

  return {
    chartLabels,
    chartValues,
    chartColors,
    legendItems,
    otherItems,
    otherTotal,
    otherColor,
    labelToChartLabel
  }
}

const nwCompColors = computed(() => {
  return nwCompLabels.value.map((_, i) => sharedPalette[i % sharedPalette.length])
})
const nwCompAgg = computed(() =>
  aggregateSlices(nwCompLabels.value, nwCompValues.value, nwCompColors.value, nwCompDisabled.value)
)
const nwCompChartLabels = computed(() => nwCompAgg.value.chartLabels)
const nwCompChartValues = computed(() => nwCompAgg.value.chartValues)
const nwCompChartColors = computed(() => nwCompAgg.value.chartColors)
const nwCompLegend = computed(() => {
  // Filter out items that are in "Other" group for the main legend
  const otherLabels = new Set(nwCompAgg.value.otherItems.map(it => it.label))
  const nameMap = stockTickerToName.value
  return nwCompAgg.value.legendItems
    .filter(it => !otherLabels.has(it.label))
    .map(it => ({ ...it, label: nameMap.get(it.label) || it.label }))
})
const nwCompOtherItems = computed(() => {
  const nameMap = stockTickerToName.value
  return nwCompAgg.value.otherItems.map(it => ({ ...it, label: nameMap.get(it.label) || it.label }))
})
const nwCompOtherCollapsed = ref(true)
const nwCompHoverForChart = computed(() => {
  const label = nwCompHover.value
  if (!label) return null
  return nwCompAgg.value.labelToChartLabel.get(label) || label
})

// Composition data (Portfolio: investments only)
// Note: DonutChart expects SpendingRange, but this chart has show-range=false so range doesn't display
let pfCompRange = ref<SpendingRange>('this_month')
const nwCompHover = ref<string | null>(null)
const pfCompHover = ref<string | null>(null)
type PortfolioGrouping = 'grouped' | 'expanded'
const pfGrouping = ref<PortfolioGrouping>('expanded')
const pfCompLabels = computed(() => {
  const sums = new Map<string, number>()
  const accs = accounts.value || []
  for (const a of accs) {
    const t = accountTypes.value.find(tt => tt.id === a.account_type_id)
    const cat = t?.category || a.account_type?.category
    const v = Number(a.current_balance_fiat || 0)
    if (!cat) continue
    if (['stocks','crypto','commodities','forex'].includes(cat)) {
      if (pfGrouping.value === 'grouped') {
        const classMap: Record<string, string> = { stocks: 'Stocks', crypto: 'Crypto', commodities: 'Commodities', forex: 'Forex' }
        const cls = classMap[cat] || cat
        sums.set(cls, (sums.get(cls) || 0) + v)
      } else {
        let label = ''
        if (cat === 'stocks') label = String(a.asset_symbol || '').toUpperCase()
        else if (cat === 'crypto') label = String(a.asset_symbol || a.currency_code || '').toUpperCase()
        else if (cat === 'commodities') {
          const code = String(a.currency_code || '').toUpperCase()
          const friendly: Record<string, string> = { XAU: 'Gold', XAG: 'Silver', XPT: 'Platinum', XPD: 'Palladium' }
          label = friendly[code] || code || 'Commodity'
        } else if (cat === 'forex') label = String(a.currency_code || '').toUpperCase()
        if (!label) label = getAccountTypeName(a.account_type_id)
        sums.set(label, (sums.get(label) || 0) + v)
      }
    }
  }
  return Array.from(sums.entries()).sort((a, b) => b[1] - a[1]).map(([label]) => label)
})
const pfCompValues = computed(() => {
  const map = new Map<string, number>()
  const accs = accounts.value || []
  for (const a of accs) {
    const t = accountTypes.value.find(tt => tt.id === a.account_type_id)
    const cat = t?.category || a.account_type?.category
    const v = Number(a.current_balance_fiat || 0)
    if (!cat) continue
    if (['stocks','crypto','commodities','forex'].includes(cat)) {
      if (pfGrouping.value === 'grouped') {
        const classMap: Record<string, string> = { stocks: 'Stocks', crypto: 'Crypto', commodities: 'Commodities', forex: 'Forex' }
        const cls = classMap[cat] || cat
        map.set(cls, (map.get(cls) || 0) + v)
      } else {
        let label = ''
        if (cat === 'stocks') label = String(a.asset_symbol || '').toUpperCase()
        else if (cat === 'crypto') label = String(a.asset_symbol || a.currency_code || '').toUpperCase()
        else if (cat === 'commodities') {
          const code = String(a.currency_code || '').toUpperCase()
          const friendly: Record<string, string> = { XAU: 'Gold', XAG: 'Silver', XPT: 'Platinum', XPD: 'Palladium' }
          label = friendly[code] || code || 'Commodity'
        } else if (cat === 'forex') label = String(a.currency_code || '').toUpperCase()
        if (!label) label = getAccountTypeName(a.account_type_id)
        map.set(label, (map.get(label) || 0) + v)
      }
    }
  }
  const labels = pfCompLabels.value
  return labels.map(l => map.get(l) || 0)
})
const pfCompColors = computed(() => {
  return pfCompLabels.value.map((_, i) => sharedPalette[i % sharedPalette.length])
})
const pfCompAgg = computed(() =>
  aggregateSlices(pfCompLabels.value, pfCompValues.value, pfCompColors.value, pfCompDisabled.value)
)
const pfCompChartLabels = computed(() => pfCompAgg.value.chartLabels)
const pfCompChartValues = computed(() => pfCompAgg.value.chartValues)
const pfCompChartColors = computed(() => pfCompAgg.value.chartColors)
const pfCompLegend = computed(() => {
  // Filter out items that are in "Other" group for the main legend
  const otherLabels = new Set(pfCompAgg.value.otherItems.map(it => it.label))
  const nameMap = stockTickerToName.value
  return pfCompAgg.value.legendItems
    .filter(it => !otherLabels.has(it.label))
    .map(it => ({ ...it, label: nameMap.get(it.label) || it.label }))
})
const pfCompOtherItems = computed(() => {
  const nameMap = stockTickerToName.value
  return pfCompAgg.value.otherItems.map(it => ({ ...it, label: nameMap.get(it.label) || it.label }))
})
const pfCompOtherCollapsed = ref(true)
const pfCompHoverForChart = computed(() => {
  const label = pfCompHover.value
  if (!label) return null
  return pfCompAgg.value.labelToChartLabel.get(label) || label
})
// Net worth composition disabled labels
const nwCompDisabled = ref<Set<string>>(new Set())
// Convert disabled tickers to display names for sidebar
const nwCompDisabledArr = computed(() => {
  const nameMap = stockTickerToName.value
  return Array.from(nwCompDisabled.value).map(ticker => nameMap.get(ticker) || ticker)
})
function toggleNwCompDisabled(displayLabel: string) {
  // Convert display name back to ticker if it's a stock
  const ticker = stockNameToTicker.value.get(displayLabel) || displayLabel
  const s = new Set(nwCompDisabled.value)
  if (s.has(ticker)) s.delete(ticker)
  else s.add(ticker)
  nwCompDisabled.value = s
}
// Portfolio composition disabled labels
const pfCompDisabled = ref<Set<string>>(new Set())
// Convert disabled tickers to display names for sidebar
const pfCompDisabledArr = computed(() => {
  const nameMap = stockTickerToName.value
  return Array.from(pfCompDisabled.value).map(ticker => nameMap.get(ticker) || ticker)
})
function togglePfCompDisabled(displayLabel: string) {
  // Convert display name back to ticker if it's a stock
  const ticker = stockNameToTicker.value.get(displayLabel) || displayLabel
  const s = new Set(pfCompDisabled.value)
  if (s.has(ticker)) s.delete(ticker)
  else s.add(ticker)
  pfCompDisabled.value = s
}
// ----- Spending state -----
type SpendingTabId = 'trends' | 'byCategory' | 'byTag'
const spendingTabs: { id: SpendingTabId; label: string }[] = [
  { id: 'trends', label: 'Spending Trends' },
  { id: 'byCategory', label: 'Spending by Category' },
  { id: 'byTag', label: 'Spending by Tag' }
]
const spendingActive = ref<SpendingTabId>('trends')

const {
  initializeSpending,
  buildStackedChart,
  totalsByCategory,
  totalsByMonth,
  averageMonthly,
  totalsByTag,
  formatCurrency: formatCurrencySpending,
  hasDataForRange
} = spending

// Separate range states for different chart types
type ButtonSpendingRange = '1m' | '3m' | '1y' | 'max'
let trendsRange = ref<ButtonSpendingRange>('3m') // For SpendingTrendsChart (old buttons)
let donutRange = ref<SpendingRange>('this_month') // For DonutCharts (new dropdown)
let spendingGrouping = ref<'master' | 'sub'>('master')
let spendingSidebarView = ref<'categories' | 'months'>('months')

// Filtered range options based on data availability (hide last_month/last_year if no data)
const allRangeOptions = [
  { label: 'This Month', value: 'this_month' },
  { label: 'Last Month', value: 'last_month' },
  { label: 'Latest 3 M', value: 'latest_3m' },
  { label: 'This Year', value: 'this_year' },
  { label: 'Last Year', value: 'last_year' },
  { label: 'All Dates', value: 'all' }
]
const filteredRangeOptions = computed(() => {
  return allRangeOptions.filter(opt => {
    if (opt.value === 'last_month') return hasDataForRange('last_month')
    if (opt.value === 'last_year') return hasDataForRange('last_year')
    return true
  })
})

// Map old button range to new dropdown range for composable functions
const mapTrendsRange = (r: ButtonSpendingRange): SpendingRange => {
  const map: Record<ButtonSpendingRange, SpendingRange> = {
    '1m': 'this_month',
    '3m': 'latest_3m',
    '1y': 'this_year',
    'max': 'all'
  }
  return map[r]
}

const spendingChart = computed(() => buildStackedChart(mapTrendsRange(trendsRange.value), spendingGrouping.value))
const spendingAverage = computed(() => averageMonthly(mapTrendsRange(trendsRange.value)))
const spendingCategories = computed(() => totalsByCategory(donutRange.value, spendingGrouping.value))
const spendingMonths = computed(() => {
  const months = totalsByMonth(mapTrendsRange(trendsRange.value))
  return [...months].reverse() // Reverse to show newest first
})

// Separate categories for Spending Trends tab (uses trendsRange instead of donutRange)
const trendsSidebarCategories = computed(() => totalsByCategory(mapTrendsRange(trendsRange.value), spendingGrouping.value))

// All months for sidebar (not affected by time-range selection)
const allSpendingMonths = computed(() => {
  const months = totalsByMonth('all')
  return [...months].reverse() // Reverse to show newest first
})

// Category donut inputs
const categoryLabels = computed(() => spendingCategories.value.map(c => c.label))
const categoryValues = computed(() => spendingCategories.value.map(c => c.amount))
const categoryColors = computed(() => spendingCategories.value.map(c => c.color))
const categoryAgg = computed(() =>
  aggregateSlices(categoryLabels.value, categoryValues.value, categoryColors.value, disabledCategoryLabels.value)
)
const categoryChartLabels = computed(() => categoryAgg.value.chartLabels)
const categoryChartValues = computed(() => categoryAgg.value.chartValues)
const categoryChartColors = computed(() => categoryAgg.value.chartColors)
const categoryLegendItems = computed(() => {
  const otherLabels = new Set(categoryAgg.value.otherItems.map(it => it.label))
  return categoryAgg.value.legendItems.filter(it => !otherLabels.has(it.label))
})
const categoryOtherItems = computed(() => categoryAgg.value.otherItems)
const categoryOtherCollapsed = ref(true)
const categoryHoverForChart = computed(() => {
  const label = hoverCategory.value
  if (!label) return null
  return categoryAgg.value.labelToChartLabel.get(label) || label
})

// Tag totals (async per range)
const tagTotals = ref<{ label: string; amount: number; color: string }[]>([])
const refreshTags = async () => {
  tagTotals.value = await totalsByTag(donutRange.value)
}
watch(donutRange, refreshTags, { immediate: true })
const tagLabels = computed(() => tagTotals.value.map(t => t.label))
const tagValues = computed(() => tagTotals.value.map(t => t.amount))
const tagColors = computed(() => tagTotals.value.map(t => t.color))
const tagAgg = computed(() =>
  aggregateSlices(tagLabels.value, tagValues.value, tagColors.value, disabledTagLabels.value)
)
const tagChartLabels = computed(() => tagAgg.value.chartLabels)
const tagChartValues = computed(() => tagAgg.value.chartValues)
const tagChartColors = computed(() => tagAgg.value.chartColors)
const tagLegendItems = computed(() => {
  const otherLabels = new Set(tagAgg.value.otherItems.map(it => it.label))
  return tagAgg.value.legendItems.filter(it => !otherLabels.has(it.label))
})
const tagOtherItems = computed(() => tagAgg.value.otherItems)
const tagOtherCollapsed = ref(true)
const tagHoverForChart = computed(() => {
  const label = hoverCategory.value
  if (!label) return null
  return tagAgg.value.labelToChartLabel.get(label) || label
})

onMounted(async () => {
  await initializeSpending()
  await refreshTags()
})

// ===== Transaction-driven refreshes (Overview + Spending) =====
const txStore = useTransactionsStore()
let txRefreshTimer: number | null = null
const scheduleStatsRefreshForTx = () => {
  if (txRefreshTimer) window.clearTimeout(txRefreshTimer)
  txRefreshTimer = window.setTimeout(async () => {
    try {
      if (activeTab.value === 'overview') {
        await refreshOverview()
      } else if (activeTab.value === 'spending') {
        await initializeSpending()
        await refreshTags()
      }
    } finally {
      // no-op
    }
  }, 150)
}
// Trigger on transaction add/update (version increments on both operations)
watch(() => txStore.transactionsVersion, scheduleStatsRefreshForTx)

const hoverCategory = ref<string | null>(null)
const hoverMonth = ref<string | null>(null)

// Hover handlers to drive highlights
const handleHoverCategoryTrends = (label: string) => { hoverCategory.value = label }
const handleLeaveCategoryTrends = () => { hoverCategory.value = null }
const handleHoverMonthTrends = (label: string) => { hoverMonth.value = label }
const handleLeaveMonthTrends = () => { hoverMonth.value = null }

const handleHoverCategoryCategory = (label: string) => { hoverCategory.value = label }
const handleLeaveCategoryCategory = () => { hoverCategory.value = null }

const handleHoverCategoryTag = (label: string) => { hoverCategory.value = label }
const handleLeaveCategoryTag = () => { hoverCategory.value = null }

// Disable/toggle state for donut charts
// Spending by Category
const disabledCategoryLabels = ref<Set<string>>(new Set())
const disabledCategoryLabelsArr = computed(() => Array.from(disabledCategoryLabels.value))
function toggleDisabledCategory(label: string) {
  const s = new Set(disabledCategoryLabels.value)
  if (s.has(label)) s.delete(label)
  else s.add(label)
  disabledCategoryLabels.value = s
}
// Spending by Tag
const disabledTagLabels = ref<Set<string>>(new Set())
const disabledTagLabelsArr = computed(() => Array.from(disabledTagLabels.value))
function toggleDisabledTag(label: string) {
  const s = new Set(disabledTagLabels.value)
  if (s.has(label)) s.delete(label)
  else s.add(label)
  disabledTagLabels.value = s
}

// Spending Trends disabled state
const disabledTrendsCategories = ref<Set<string>>(new Set())
const disabledTrendsCategoriesArr = computed(() => Array.from(disabledTrendsCategories.value))
function toggleDisabledTrendsCategory(label: string) {
  const s = new Set(disabledTrendsCategories.value)
  if (s.has(label)) s.delete(label)
  else s.add(label)
  disabledTrendsCategories.value = s
}
const disabledTrendsMonths = ref<Set<string>>(new Set())
const disabledTrendsMonthsArr = computed(() => Array.from(disabledTrendsMonths.value))
function toggleDisabledTrendsMonth(label: string) {
  const s = new Set(disabledTrendsMonths.value)
  if (s.has(label)) s.delete(label)
  else s.add(label)
  disabledTrendsMonths.value = s
}

// ----- Portfolio state -----
// Reuse the shared portfolio instance from above (line 1040)
const {
  aum,
  breakdown,
  riskMetrics,
  projected1Y,
  refresh,
  formatCurrency: formatCurrencyPortfolio,
  buildPerformanceSeries,
  sidebarGroups,
  dispose: disposePortfolioTab,
  computeVariance,
  variance
} = portfolio
const risk = computed(() => riskMetrics.value)
const projected = computed(() => projected1Y.value)

// Tooltip is static (percentile descriptions); no dynamic tooltip metrics needed
// All-time percent change for AUM card (based on returns module)
const hasAllTimePct = computed(() => {
  const invested = Number(breakdown.value?.fundsInvested || 0)
  return invested > 0
})
const allTimePct = computed(() => {
  const invested = Number(breakdown.value?.fundsInvested || 0)
  if (!(invested > 0)) return 0
  const totalReturns = Number(breakdown.value?.totalReturns || 0)
  return totalReturns / invested
})

// Abbreviated formatter for AUM display (shows 1.234M for values >= 1M)
const formatAumAbbreviated = (value: number): string => {
  const absValue = Math.abs(value)
  if (absValue >= 1000000) {
    const millions = value / 1000000
    return `${value < 0 ? '-' : ''}${millions.toFixed(3)}M`
  }
  return formatCurrencyPortfolio(value)
}

// Auto-scale projected values row to prevent overflow
const projRowRef = ref<HTMLElement | null>(null)
const projRowInnerRef = ref<HTMLElement | null>(null)
const projScale = ref(1)
let observer: MutationObserver | null = null

const recalcProjScale = () => {
  const outer = projRowRef.value
  const inner = projRowInnerRef.value
  if (!outer || !inner || !(inner instanceof Element)) {
    return
  }

  // Force layout recalculation
  inner.offsetHeight

  // Reset to 1 to measure natural width
  projScale.value = 1

  // Get measurements after reset
  const available = outer.clientWidth || 400 // fallback to reasonable width
  const needed = inner.scrollWidth


  if (available > 0 && needed > 0) {
    const s = Math.min(1, Math.max(0.7, available / needed)) // Allow down to 70% scale - more readable
    projScale.value = s
  } else {
    // Emergency scaling for very large numbers
    projScale.value = 0.7
  }
}

const setupObserver = () => {
  const inner = projRowInnerRef.value
  if (!inner || observer || !(inner instanceof Element)) return

  observer = new MutationObserver(() => {
    // Debounce the recalculation
    if (inner && inner instanceof Element) {
      clearTimeout((inner as any).__recalcTimeout)
      ;(inner as any).__recalcTimeout = setTimeout(recalcProjScale, UI_DELAYS.SHORT)
    }
  })

  observer.observe(inner, {
    childList: true,
    subtree: true,
    characterData: true
  })
}

onMounted(() => {
  // Initial setup
  requestAnimationFrame(() => {
    // Check for extremely large numbers immediately
    const values = [Math.abs(projected.value.low), Math.abs(projected.value.mid), Math.abs(projected.value.high)]
    const maxValue = Math.max(...values)

    if (maxValue > 10000000) {
      projScale.value = 0.7 // 70% scale - more readable
    } else {
      recalcProjScale()
    }
    setupObserver()
  })
  window.addEventListener('resize', recalcProjScale)
})

watch([projected, risk], () => {
  // Check for extremely large numbers and apply emergency scaling
  const values = [Math.abs(projected.value.low), Math.abs(projected.value.mid), Math.abs(projected.value.high)]
  const maxValue = Math.max(...values)

  if (maxValue > 10000000) { // Over 10M - much higher threshold
    projScale.value = 0.7 // 70% scale - more readable
  }

  // Small delay to ensure DOM has updated with new values
  setTimeout(() => {
    recalcProjScale()
    setupObserver()
  }, 100)
})

// NOTE: resize listener and observer cleanup consolidated in onBeforeUnmount at end of file

watch(activeTab, async (tab) => {
  if (tab === 'portfolio') {
    await refresh()
    // If variance hasn't been computed yet (from lite prefetch), compute it now
    if (variance.value === 0) {
      await computeVariance('max')
    }
    // Recalc scale after data loads
    setTimeout(() => {
      recalcProjScale()
      setupObserver()
    }, 200)
  }
  // Update scroll state when tab changes (layout might change)
  setTimeout(() => updateStatisticsScrollState(), 50)
}, { immediate: true })

// Performance chart state
import type { PortfolioRange } from '@/composables/usePortfolioMetrics'
const portfolioRange = ref<PortfolioRange>('3m')
type PortfolioSubTab = 'performance' | 'realtime' | 'composition'
const portfolioActive = ref<PortfolioSubTab>('performance')
const perfData = computed(() => {
  const result = buildPerformanceSeries(portfolioRange.value)
  return result
})
const perfLabels = computed(() => (perfData.value.labels.length ? perfData.value.labels : ['']))
const perfBars = computed(() => (perfData.value.bars.length ? perfData.value.bars : [0]))
const perfCumulative = computed(() => (perfData.value.cumulative.length ? perfData.value.cumulative : [0]))

// Sidebar groups
const portfolioGroups = computed(() => sidebarGroups.value)

// Asset detail modal state
const selectedAssetId = ref<string | null>(null)
const showAssetDetailModal = computed(() => selectedAssetId.value !== null)

const openAssetDetail = (accountId: string) => {
  selectedAssetId.value = accountId
}

const closeAssetDetail = () => {
  selectedAssetId.value = null
}

// Investments-only realtime series
const { buildInvestmentSeries } = useNetWorthRealtime()
const investmentStore = useRealtimeStore()
let portfolioRtRange = ref<RealtimeRange>('1D')
// Use shallowRef for chart data arrays - we always replace entirely, no deep reactivity needed
const portfolioRtLabels = shallowRef<string[]>([])
const portfolioRtValues = shallowRef<(number | null)[]>([])
let portfolioRtTimer: number | null = null
// 1D baseline at local midnight (AUM at first point on/after midnight)
const portfolioRt1dBaselineAum = ref<number | null>(null)
// 1H baseline at first non-null point in the 1H window
const portfolioRt1hBaselineAum = ref<number | null>(null)

// Keep the latest realtime point aligned with live AUM immediately after any valuation changes
// (Matching the pattern used by net worth chart in Dashboard.vue)
watch(aum, (v) => {
  if (portfolioRtValues.value.length > 0) {
    const next = portfolioRtValues.value.slice()
    next[next.length - 1] = Number(v || 0)
    portfolioRtValues.value = next
  }
})
const schedulePortfolioRtRefresh = () => {
  if (portfolioRtTimer !== null) window.clearTimeout(portfolioRtTimer)

  // Don't schedule if tab is hidden
  if (!isChartTabVisible) {
    return
  }

  // Granular update intervals synced with data resolution
  let delay: number
  switch (portfolioRtRange.value) {
    case '1H':
      delay = 60000 // 1 minute (minute data)
      break
    case '1D':
      delay = 600000 // 10 minutes (10-min data)
      break
    case '1W':
    case '1M':
      delay = 3600000 // 1 hour (hourly data)
      break
    default:
      delay = 1800000 // 30 minutes (daily data)
  }

  portfolioRtTimer = window.setTimeout(async () => {
    // Check visibility again before refreshing (in case tab became hidden)
    if (document.visibilityState === 'visible') {
      await refreshPortfolioRt()
      schedulePortfolioRtRefresh()
    }
  }, delay)
}
const refreshPortfolioRt = async () => {
  // Coordinate with net worth chart: skip if another chart refreshed recently
  const now = Date.now()
  const timeSinceLastRefresh = now - lastChartRefreshTime.value
  if (timeSinceLastRefresh < REFRESH.MIN_CHART_INTERVAL) {
    // Too soon - use cached data only (check NEW cache first, then legacy)
    let cached = investmentStore.getInvestmentSeries(portfolioRtRange.value)
    if (!cached || cached.labels.length === 0) {
      cached = investmentStore.getInvestmentSeriesLegacy(portfolioRtRange.value)
    }
    
    if (cached && cached.labels.length > 0) {
      portfolioRtLabels.value = cached.labels
      portfolioRtValues.value = cached.values

      // Reconcile first point to match Returns module percentage - but ONLY if it's the actual inception point
      // This ensures chart's change % always matches breakdown.totalReturns / breakdown.fundsInvested
      // without modifying historical mid-timeline points that just happen to be first in the visible window
      if (portfolioRtValues.value.length > 0) {
        // Find first non-null point in current range
        let firstTimestamp: string | null = null
        for (let i = 0; i < portfolioRtLabels.value.length; i++) {
          if (typeof portfolioRtValues.value[i] === 'number' && portfolioRtValues.value[i] !== null) {
            firstTimestamp = portfolioRtLabels.value[i]
            break
          }
        }

        if (firstTimestamp) {
          // Get all-time series to find the true inception point (check NEW cache first, then legacy)
          let allTimeCached = investmentStore.getInvestmentSeries('All-time')
          if (!allTimeCached || allTimeCached.labels.length === 0) {
            allTimeCached = investmentStore.getInvestmentSeriesLegacy('All-time')
          }
          let inceptionTimestamp: string | null = null

          if (allTimeCached && allTimeCached.labels.length > 0) {
            // Use cached all-time data
            for (let i = 0; i < allTimeCached.labels.length; i++) {
              if (typeof allTimeCached.values[i] === 'number' && allTimeCached.values[i] !== null && isFinite(allTimeCached.values[i]!)) {
                inceptionTimestamp = allTimeCached.labels[i]
                break
              }
            }
          } else {
            // Fetch all-time if not cached
            const allTimePts = await buildInvestmentSeries('All-time')
            for (const pt of allTimePts) {
              if (typeof pt.v === 'number' && pt.v !== null && isFinite(pt.v)) {
                inceptionTimestamp = pt.t
                break
              }
            }
          }

          // Only reconcile if the first point in this range IS the inception point
          // Compare timestamps (allow same hour to handle bucket rounding)
          const firstDate = new Date(firstTimestamp)
          const inceptionDate = inceptionTimestamp ? new Date(inceptionTimestamp) : null
          const isInceptionPoint = inceptionDate &&
            Math.abs(firstDate.getTime() - inceptionDate.getTime()) < 3600000 // Within 1 hour

          if (isInceptionPoint) {
            const lastValue = Number(aum.value || 0)
            const fundsInv = Number(breakdown.value?.fundsInvested || 0)
            const totalRet = Number(breakdown.value?.totalReturns || 0)

            if (fundsInv > 0 && lastValue > 0) {
              const targetPercentage = totalRet / fundsInv
              const adjustedFirstValue = lastValue / (1 + targetPercentage)

              // Find first non-null index and adjust it
              for (let i = 0; i < portfolioRtValues.value.length; i++) {
                if (typeof portfolioRtValues.value[i] === 'number' && portfolioRtValues.value[i] !== null) {
                  portfolioRtValues.value[i] = adjustedFirstValue
                  break
                }
              }
            }
          }
        }
      }

      // IMPORTANT: Update baseline even when using cached data to ensure change indicator is correct
      let baseline: number | null = null
      for (let i = 0; i < portfolioRtValues.value.length; i++) {
        const v = portfolioRtValues.value[i]
        const ts = portfolioRtLabels.value[i]
        const t = ts ? new Date(ts) : null
        if (t && !isNaN(t.getTime()) && typeof v === 'number' && isFinite(v)) { baseline = v; break }
      }
      if (baseline == null) {
        for (const v of portfolioRtValues.value) { if (typeof v === 'number' && isFinite(v)) { baseline = v; break } }
      }
      // Store baseline for 1H and 1D ranges (used for special delta calculations)
      if (portfolioRtRange.value === '1D') {
        portfolioRt1dBaselineAum.value = (typeof baseline === 'number' && isFinite(baseline)) ? baseline : null
      } else if (portfolioRtRange.value === '1H') {
        portfolioRt1hBaselineAum.value = (typeof baseline === 'number' && isFinite(baseline)) ? baseline : null
      } else {
        portfolioRt1dBaselineAum.value = null
        portfolioRt1hBaselineAum.value = null
      }
      return
    }
    // No cache - fall through to refresh
  }

  // Warm from cache (check NEW cache first, then legacy)
  let cached = investmentStore.getInvestmentSeries(portfolioRtRange.value)
  if (!cached || cached.labels.length === 0) {
    cached = investmentStore.getInvestmentSeriesLegacy(portfolioRtRange.value)
  }
  
  if (cached && cached.labels.length > 0) {
    portfolioRtLabels.value = cached.labels
    portfolioRtValues.value = cached.values
  }
  const pts = await buildInvestmentSeries(portfolioRtRange.value)
  portfolioRtLabels.value = pts.map(p => p.t)
  portfolioRtValues.value = pts.map(p => (p.v === null ? null : p.v))
  // Align the last absolute point with live AUM so the current bucket floats
  if (portfolioRtValues.value.length > 0) {
    portfolioRtValues.value[portfolioRtValues.value.length - 1] = Number(aum.value || 0)
  }

  // Reconcile first point to match Returns module percentage - but ONLY if it's the actual inception point
  // This ensures chart's change % always matches breakdown.totalReturns / breakdown.fundsInvested
  // without modifying historical mid-timeline points that just happen to be first in the visible window
  if (portfolioRtValues.value.length > 0) {
    // Find first non-null point in current range
    let firstTimestamp: string | null = null
    for (let i = 0; i < portfolioRtLabels.value.length; i++) {
      if (typeof portfolioRtValues.value[i] === 'number' && portfolioRtValues.value[i] !== null) {
        firstTimestamp = portfolioRtLabels.value[i]
        break
      }
    }

    if (firstTimestamp) {
      // Get all-time series to find the true inception point
      const allTimePts = await buildInvestmentSeries('All-time')
      let inceptionTimestamp: string | null = null
      for (const pt of allTimePts) {
        if (typeof pt.v === 'number' && pt.v !== null && isFinite(pt.v)) {
          inceptionTimestamp = pt.t
          break
        }
      }

      // Only reconcile if the first point in this range IS the inception point
      // Compare timestamps (allow same hour to handle bucket rounding)
      const firstDate = new Date(firstTimestamp)
      const inceptionDate = inceptionTimestamp ? new Date(inceptionTimestamp) : null
      const isInceptionPoint = inceptionDate &&
        Math.abs(firstDate.getTime() - inceptionDate.getTime()) < 3600000 // Within 1 hour

      if (isInceptionPoint) {
        const lastValue = Number(aum.value || 0)
        const fundsInv = Number(breakdown.value?.fundsInvested || 0)
        const totalRet = Number(breakdown.value?.totalReturns || 0)

        if (fundsInv > 0 && lastValue > 0) {
          const targetPercentage = totalRet / fundsInv
          const adjustedFirstValue = lastValue / (1 + targetPercentage)

          // Find first non-null index and adjust it
          for (let i = 0; i < portfolioRtValues.value.length; i++) {
            if (typeof portfolioRtValues.value[i] === 'number' && portfolioRtValues.value[i] !== null) {
              portfolioRtValues.value[i] = adjustedFirstValue
              break
            }
          }
        }
      }
    }
  }

  // Capture baseline AUM for ALL ranges (first non-null point in window)
  let baseline: number | null = null
  for (let i = 0; i < portfolioRtValues.value.length; i++) {
    const v = portfolioRtValues.value[i]
    const ts = portfolioRtLabels.value[i]
    const t = ts ? new Date(ts) : null
    if (t && !isNaN(t.getTime()) && typeof v === 'number' && isFinite(v)) { baseline = v; break }
  }
  if (baseline == null) {
    for (const v of portfolioRtValues.value) { if (typeof v === 'number' && isFinite(v)) { baseline = v; break } }
  }

  // Store baseline for 1H and 1D ranges (used for special delta calculations)
  if (portfolioRtRange.value === '1D') {
    portfolioRt1dBaselineAum.value = (typeof baseline === 'number' && isFinite(baseline)) ? baseline : null
  } else if (portfolioRtRange.value === '1H') {
    portfolioRt1hBaselineAum.value = (typeof baseline === 'number' && isFinite(baseline)) ? baseline : null
  } else {
    portfolioRt1dBaselineAum.value = null
    portfolioRt1hBaselineAum.value = null
  }
  // Persist
  investmentStore.setInvestmentSeriesLegacy(portfolioRtRange.value, portfolioRtLabels.value, portfolioRtValues.value)

  // Update coordination timestamp
  lastChartRefreshTime.value = Date.now()
  lastChartBroadcastRefreshTime = Date.now()

  // Broadcast to other tabs that chart refreshed
  if (chartRefreshBC) {
    chartRefreshBC.postMessage({ type: 'chart-refreshed', timestamp: lastChartBroadcastRefreshTime })
  }
}
const handlePortfolioRtRangeChange = async (v: string) => {
  const internalRange = mapDisplayToInternal(v)
  portfolioRtRange.value = internalRange
  if (portfolioRtTimer !== null) {
    window.clearTimeout(portfolioRtTimer)
    portfolioRtTimer = null
  }
  await refreshPortfolioRt()
  schedulePortfolioRtRefresh()
}
watch(portfolioActive, async (v) => {
  if (v === 'realtime') {
    await refreshPortfolioRt()
    schedulePortfolioRtRefresh()
  } else if (portfolioRtTimer !== null) {
    window.clearTimeout(portfolioRtTimer)
    portfolioRtTimer = null
  }
})

// Watch for AUM changes and refresh portfolio (triggered by manual price refresh)
// This ensures sidebar, returns module, and charts all update in sync
let lastAumRefreshTime = ref(0)
watch(aum, async (newVal, oldVal) => {
  // Only refresh if on portfolio tab
  if (activeTab.value !== 'portfolio') return

  // Debounce: wait at least 2 seconds between refreshes
  const now = Date.now()
  if (now - lastAumRefreshTime.value < 2000) return

  // Only trigger if AUM actually changed meaningfully
  if (!oldVal || Math.abs(newVal - oldVal) < 0.01) return

  lastAumRefreshTime.value = now
  
  // Refresh realtime chart if in realtime view
  if (portfolioActive.value === 'realtime') {
    await refreshPortfolioRt()
  }
  
  // Always refresh portfolio metrics for sidebar and P/L chart sync
  // Note: sidebar profits update automatically via computed properties,
  // but monthly P/L chart needs compute() to recalculate current month's P/L
  await refreshPortfolio()
}, { flush: 'post' })

// Portfolio realtime hover-aware sidebar metrics (AUM)
let portfolioRtHoverIndex = ref<number | null>(null)
const portfolioRtFirstValue = computed<number | null>(() => {
  // Find first valid value in current window (for change baseline)
  for (const v of portfolioRtValues.value) {
    if (typeof v === 'number' && isFinite(v)) return Number(v)
  }
  return null
})

// ----- Cashflow state -----
type CashflowMode = 'breakdown' | 'sankey'
const cashflowMode = ref<CashflowMode>('breakdown')
const cashflowRange = ref<CashflowRange>('3m')

// Sankey-specific range (uses same filtered options as spending charts)
const sankeyRange = ref<SpendingRange>('this_month')
const sankeyRangeOptions = filteredRangeOptions

// Budget categories for Sankey chart
const { categories: budgetCategories, fetchCategories } = useBudgetCategories()
const cashflowRanges = [
  { id: '1m', label: '1M' },
  { id: '3m', label: '3M' },
  { id: '1y', label: '1Y' },
  { id: 'max', label: 'Max' }
] as const
const setCashflowRange = (r: CashflowRange) => { cashflowRange.value = r }

// Convert cashflowRanges to Select3D format
const cashflowRangeOptions = computed(() => 
  cashflowRanges.map(r => ({ label: r.label, value: r.id }))
)

const rangeBounds = (range: CashflowRange) => {
  const now = new Date()
  const startOfMonthUTC = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1))
  const addMonthsUTC = (d: Date, delta: number) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + delta, 1))
  const monthKey = (d: Date) => `${d.getUTCFullYear()}-${String(d.getUTCMonth()+1).padStart(2,'0')}-01`

  const current = startOfMonthUTC(now)
  let fromDate = current  // 1m = current month
  if (range === '3m') fromDate = addMonthsUTC(current, -2)
  else if (range === '1y') fromDate = addMonthsUTC(current, -11)
  else if (range === 'max') fromDate = new Date('1970-01-01T00:00:00Z')

  return { from: monthKey(fromDate), toExclusive: monthKey(addMonthsUTC(current, 1)) }
}

// Sankey range bounds (using SpendingRange options)
const sankeyRangeBounds = (range: SpendingRange) => {
  const now = new Date()
  const startOfMonthUTC = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1))
  const addMonthsUTC = (d: Date, delta: number) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + delta, 1))
  const monthKey = (d: Date) => `${d.getUTCFullYear()}-${String(d.getUTCMonth()+1).padStart(2,'0')}-01`
  const current = startOfMonthUTC(now)

  let fromDate = current
  let toExclusive: string

  if (range === 'this_month') {
    fromDate = current
    const today = new Date()
    const tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1)
    // Format using local date values to avoid timezone bugs
    const yyyy = tomorrow.getFullYear()
    const mm = String(tomorrow.getMonth() + 1).padStart(2, '0')
    const dd = String(tomorrow.getDate()).padStart(2, '0')
    toExclusive = `${yyyy}-${mm}-${dd}`
  } else if (range === 'last_month') {
    fromDate = addMonthsUTC(current, -1)
    toExclusive = monthKey(current)
  } else if (range === 'latest_3m') {
    fromDate = addMonthsUTC(current, -2)
    toExclusive = monthKey(addMonthsUTC(current, 1))
  } else if (range === 'this_year') {
    fromDate = new Date(Date.UTC(now.getUTCFullYear(), 0, 1))
    const today = new Date()
    const tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1)
    // Format using local date values to avoid timezone bugs
    const yyyy = tomorrow.getFullYear()
    const mm = String(tomorrow.getMonth() + 1).padStart(2, '0')
    const dd = String(tomorrow.getDate()).padStart(2, '0')
    toExclusive = `${yyyy}-${mm}-${dd}`
  } else if (range === 'last_year') {
    fromDate = new Date(Date.UTC(now.getUTCFullYear() - 1, 0, 1))
    toExclusive = monthKey(new Date(Date.UTC(now.getUTCFullYear(), 0, 1)))
  } else { // 'all'
    fromDate = new Date('1970-01-01T00:00:00Z')
    toExclusive = monthKey(addMonthsUTC(current, 1))
  }

  return { from: monthKey(fromDate), toExclusive }
}

// Filter transactions for Sankey based on sankeyRange
const sankeyTransactions = computed(() => {
  if (!cfAllTxAll.value) return []
  const { from, toExclusive } = sankeyRangeBounds(sankeyRange.value)
  return cfAllTxAll.value.filter((tx: any) => {
    const txDate = tx.date || ''
    return txDate >= from && txDate < toExclusive
  })
})

// (TIA debug removed)

// Load transaction history for cashflow tab (filtered by range for better performance)
// Use shallowRef for large transaction arrays - we always replace entirely
const cfAllTxAll = shallowRef<Transaction[]>([])
let lastLoadedFrom: string | null = null
let lastLoadedTo: string | null = null
let pendingCfTxsLoad: Promise<void> | null = null

// Monthly summary data for "By Month" sidebar (fetched separately for efficiency)
const cfMonthlySummary = shallowRef<Array<{ month: string; total_in: number; total_out: number }>>([])

const fetchMonthlySummary = async () => {
  if (!auth.user) {
    cfMonthlySummary.value = []
    return
  }

  // Check cache first (valid for 5 minutes)
  const CACHE_KEY = `cashflow_summary_v2_${auth.user.id}` // v2 = includes decrypted fiat_amount
  const CACHE_DURATION = 5 * 60 * 1000 // 5 minutes
  try {
    const cached = sessionStorage.getItem(CACHE_KEY)
    if (cached) {
      const { data, timestamp } = JSON.parse(cached)
      if (Date.now() - timestamp < CACHE_DURATION) {
        cfMonthlySummary.value = data
        return
      }
    }
  } catch {}

  try {
    // Optimization: Only fetch last 24 months of transactions (not all-time)
    const now = new Date()
    const twoYearsAgo = new Date(now.getFullYear() - 2, now.getMonth(), 1)
    const startDate = twoYearsAgo.toISOString().split('T')[0]

    // Fetch transactions directly and aggregate client-side to support encrypted-only mode
    let txs = await supabaseRequest<Array<{ date: string; transaction_type: string; amount?: number; fiat_amount?: number; payee?: string; amount_encrypted?: string; payee_encrypted?: string }>>(
      client => client
        .from('transactions')
        .select('id, date, transaction_type, amount_encrypted, fiat_amount_encrypted, payee_encrypted')
        .eq('user_id', auth.user!.id)
        .gte('date', startDate) // Only last 24 months
        .order('date', { ascending: true }),
      { context: 'statistics.monthlyCashflowSummary', retries: 1 }
    ) || []

    // Decrypt results
    if (txs.length > 0) {
      try {
        const fieldsToDecrypt: EncryptableField[] = ['amount', 'fiat_amount', 'payee']
        txs = await encryption.decryptBatch(
          txs as unknown as Record<string, unknown>[],
          fieldsToDecrypt,
          auth.user!.id
        ) as unknown as typeof txs
      } catch (e) {
        console.error('[Statistics] Failed to decrypt monthly summary transactions:', e)
      }
    }

    // Aggregate by month
    const monthlyMap = new Map<string, { total_in: number; total_out: number }>()
    for (const t of txs) {
      // Skip starting balance transactions
      if (String(t.payee || '').toLowerCase() === 'starting balance') continue

      const txDate = new Date(t.date)
      const monthKey = `${txDate.getUTCFullYear()}-${String(txDate.getUTCMonth() + 1).padStart(2, '0')}-01`

      if (!monthlyMap.has(monthKey)) {
        monthlyMap.set(monthKey, { total_in: 0, total_out: 0 })
      }

      const entry = monthlyMap.get(monthKey)!
      // Include all inflows for monthly overview sidebar
      if (t.transaction_type === 'inflow') {
        entry.total_in += Number(t.fiat_amount || t.amount || 0)
      } else if (t.transaction_type === 'outflow') {
        entry.total_out += Number(t.amount || 0)
      }
    }

    // Convert to array and sort by month
    const result = Array.from(monthlyMap.entries())
      .map(([month, { total_in, total_out }]) => ({ month, total_in, total_out }))
      .sort((a, b) => a.month.localeCompare(b.month))

    cfMonthlySummary.value = result

    // Cache result for 5 minutes
    try {
      sessionStorage.setItem(CACHE_KEY, JSON.stringify({
        data: result,
        timestamp: Date.now()
      }))
    } catch {}
  } catch (error) {
    console.error('[Statistics] Failed to fetch monthly summary:', error)
  }
}

const ensureAllTxLoaded = async (forceReload = false) => {
  // If a fetch is already in progress, wait for it
  if (pendingCfTxsLoad) {
    await pendingCfTxsLoad
    return
  }

  // Get ranges for both cashflow bar graph AND sankey
  const cfBounds = rangeBounds(cashflowRange.value)
  const sankeyBounds = sankeyRangeBounds(sankeyRange.value)

  // Use the widest range to ensure both have data
  const useMaxRange = cashflowRange.value === 'max'
  let from = cfBounds.from
  let toExclusive = cfBounds.toExclusive

  if (!useMaxRange) {
    // Expand to include sankey range if needed
    if (sankeyBounds.from < from) from = sankeyBounds.from
    if (sankeyBounds.toExclusive > toExclusive) toExclusive = sankeyBounds.toExclusive
  }

  // Check if we already have data that covers the requested range
  if (!forceReload && cfAllTxAll.value.length > 0 && lastLoadedFrom && lastLoadedTo) {
    // If cached range covers requested range, use cache
    const cacheCoversRequest = lastLoadedFrom <= from && lastLoadedTo >= toExclusive
    if (cacheCoversRequest || useMaxRange) {
      return
    }
  }

  if (!auth.user) {
    cfAllTxAll.value = []
    return
  }

  // Start loading and cache the promise
  pendingCfTxsLoad = (async () => {
    try {
      const chunkSize = 1000
      const allRows: Transaction[] = []
      let offset = 0
      let hasMore = true

      // Fetch in chunks to handle large transaction counts
      while (hasMore) {
        let query = supabase
          .from('transactions')
          .select(`
            *,
            from_account:accounts!from_account_id(name_encrypted, account_type_id),
            to_account:accounts!to_account_id(name_encrypted, account_type_id),
            budget_category:budget_categories!budget_category_id(name_encrypted)
          `)
          .eq('user_id', auth.user!.id)
          .order('date', { ascending: true })
          .range(offset, offset + chunkSize - 1)

        // Only add date filter for non-max ranges
        if (!useMaxRange) {
          query = query.gte('date', from).lt('date', toExclusive)
        }

        const { data, error } = await query
        
        if (error) {
          console.error('[Statistics] Failed to fetch cashflow transactions:', error)
          break
        }

        const rows = (data || []) as Transaction[]
        
        if (rows.length === 0) {
          hasMore = false
        } else {
          allRows.push(...rows)
          // If we got fewer rows than requested, we've reached the end
          hasMore = rows.length === chunkSize
          offset += chunkSize
        }
      }

      // Decrypt results
      let decryptedRows = allRows
      if (allRows.length > 0) {
        try {
          const fieldsToDecrypt: EncryptableField[] = ['amount', 'fiat_amount', 'payee', 'memo']
          decryptedRows = await encryption.decryptBatch(
            allRows as unknown as Record<string, unknown>[],
            fieldsToDecrypt,
            auth.user!.id
          ) as unknown as typeof allRows
        } catch (e) {
          console.error('[Statistics] Failed to decrypt cashflow transactions:', e)
        }
      }

      cfAllTxAll.value = decryptedRows
      // Cache the actual date range we loaded
      lastLoadedFrom = useMaxRange ? '1970-01-01' : from
      lastLoadedTo = useMaxRange ? '9999-12-31' : toExclusive
    } finally {
      pendingCfTxsLoad = null
    }
  })()

  await pendingCfTxsLoad
}

// Reload when switching to cashflow tab or when range changes
watch([activeTab, cashflowRange, sankeyRange], async ([tab, _cfRange, _skRange], [oldTab, _oldCfRange, _oldSkRange]) => {
  if (tab === 'cashflow') {
    // Let ensureAllTxLoaded check cache key - don't force reload
    // It will only fetch if the combined range is different from what's cached
    await ensureAllTxLoaded(false)

    // Fetch monthly summary for sidebar (always fetch on tab change or range change)
    await fetchMonthlySummary()

    // Only fetch categories on initial tab load
    if (oldTab !== 'cashflow') {
      await fetchCategories()
    }
  }
})

// Helper function to identify starting balance transactions
const isStartingBalanceTransaction = (t: Transaction) => {
  return String(t.payee || '').toLowerCase() === 'starting balance'
}

// Inflows/outflows from transactions within range (cash categories only)
const cfInflows = computed(() => {
  const tx = cfAllTxAll.value || []
  const bounds = rangeBounds(cashflowRange.value)
  let sum = 0
  for (const t of tx) {
    // Filter by date range
    if (t.date >= bounds.from && t.date < bounds.toExclusive) {
      // Only include inflows to on-budget accounts
      if (t.transaction_type === 'inflow' && 
          !isStartingBalanceTransaction(t) &&
          isOnBudgetAccountType(t.from_account?.account_type_id)) {
        sum += Number(t.fiat_amount || t.amount || 0)
      }
    }
  }
  return sum
})
const cfOutflows = computed(() => {
  const tx = cfAllTxAll.value || []
  const bounds = rangeBounds(cashflowRange.value)
  let sum = 0
  for (const t of tx) {
    // Filter by date range
    if (t.date >= bounds.from && t.date < bounds.toExclusive) {
      if (t.transaction_type === 'outflow' && !isStartingBalanceTransaction(t)) {
        sum += Number(t.amount || 0)
      }
    }
  }
  return sum
})
const cfNet = computed(() => cfInflows.value - cfOutflows.value)

// Helper to check if account type is on-budget
const isOnBudgetAccountType = (typeId?: string) => {
  if (!typeId) return false
  const t = accountTypes.value.find(tt => tt.id === typeId)
  return t?.category === 'on_budget'
}

// Investments breakdown within timeframe
const isInvestmentAccountType = (typeId?: string) => {
  if (!typeId) return false
  const t = accountTypes.value.find(tt => tt.id === typeId)
  return !!t && ['stocks','crypto','commodities','forex','real_estate'].includes(t.category)
}
const cfInvInflows = computed(() => {
  // Money entering cash from investments (sell): transfer/investment where from is investment and to is cash-like
  const tx = cfAllTxAll.value || []
  const bounds = rangeBounds(cashflowRange.value)
  let sum = 0
  for (const t of tx) {
    if (isStartingBalanceTransaction(t)) continue
    // Filter by date range
    if (t.date >= bounds.from && t.date < bounds.toExclusive) {
      const fromType = t.from_account?.account_type_id
      const toType = t.to_account?.account_type_id
      const fromIsInv = isInvestmentAccountType(fromType)
      const toIsInv = isInvestmentAccountType(toType)
      if ((t.transaction_type === 'transfer' || t.transaction_type === 'investment') && fromIsInv && !toIsInv) {
        sum += Number(t.fiat_amount || t.amount || 0)
      }
    }
  }
  return sum
})
const cfInvOutflows = computed(() => {
  // Money leaving cash into investments (buy): transfer/investment where to is investment and from is cash-like
  const tx = cfAllTxAll.value || []
  const bounds = rangeBounds(cashflowRange.value)
  let sum = 0
  for (const t of tx) {
    if (isStartingBalanceTransaction(t)) continue
    // Filter by date range
    if (t.date >= bounds.from && t.date < bounds.toExclusive) {
      const fromType = t.from_account?.account_type_id
      const toType = t.to_account?.account_type_id
      const toIsInv = isInvestmentAccountType(toType)
      const fromIsInv = isInvestmentAccountType(fromType)
      if ((t.transaction_type === 'transfer' || t.transaction_type === 'investment') && toIsInv && !fromIsInv) {
        sum += Number(t.amount || 0)
      }
    }
  }
  return sum
})
const cfNetInvested = computed(() => cfInvOutflows.value - cfInvInflows.value)

// Abbreviated currency formatter for Cumulative Cashflow card (below 1250px)
const formatCurrencyAbbreviated = (amount: number): string => {
  const absAmount = Math.abs(amount)
  const sign = amount < 0 ? '-' : ''
  
  const currencyCode = userPrimaryCurrency.value || 'USD'
  const currencySymbol = getCurrencySymbol(currencyCode)
  
  if (absAmount >= 1_000_000) {
    const value = absAmount / 1_000_000
    const formatted = Number(value.toFixed(2))
    return `${sign}${currencySymbol}${formatted.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}M`
  } else if (absAmount >= 1_000) {
    const value = absAmount / 1_000
    const formatted = Number(value.toFixed(2))
    return `${sign}${currencySymbol}${formatted.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}k`
  } else {
    return formatCurrency(amount)
  }
}

// Abbreviated currency formatter for assets/debts on small screens (415px and under)
// Shows values over 12,345.67 as 12.345k (3 decimals) and over 1M as 1.234M (3 decimals)
const formatCurrencyAbbreviatedSmall = (amount: number): string => {
  const absAmount = Math.abs(amount)
  const sign = amount < 0 ? '-' : ''
  
  const currencyCode = userPrimaryCurrency.value || 'USD'
  const currencySymbol = getCurrencySymbol(currencyCode)
  
  if (absAmount >= 1_000_000) {
    const value = absAmount / 1_000_000
    const formatted = Number(value.toFixed(3))
    return `${sign}${currencySymbol}${formatted.toLocaleString('en-US', { minimumFractionDigits: 3, maximumFractionDigits: 3 })}M`
  } else if (absAmount > 12_345.67) {
    const value = absAmount / 1_000
    const formatted = Number(value.toFixed(3))
    return `${sign}${currencySymbol}${formatted.toLocaleString('en-US', { minimumFractionDigits: 3, maximumFractionDigits: 3 })}k`
  } else {
    return formatCurrency(amount)
  }
}

// Liquidity: on-budget current balance and average expenses
const onBudgetNow = computed(() => useAccounts().onBudgetTotal.value || 0)
// Compute average monthly expenses excluding Investments with current-month projection (run-rate)
// Uses checkpoint-based monthlyOutflows from useCashflow
const avgMonthlyExpenses = computed(() => {
  const outflows = monthlyOutflows.value

  if (!outflows || Object.keys(outflows).length === 0) {
    return 0
  }

  // Identify Investment sub-category IDs (children of master "Investments")
  const investmentIds = (budgetCategories.value || [])
    .filter((c: any) => c?.parent_id && String(c?.name || '').toLowerCase() === 'investments')
    .map((c: any) => c.id)

  // Build per-month totals excluding Investments
  const monthSum = new Map<string, number>() // key = 'YYYY-MM-01' (UTC), value = sum outflows excl. investments
  let earliest: Date | null = null

  for (const [monthKey, categories] of Object.entries(outflows)) {
    const d = new Date(monthKey)
    if (!isNaN(d.getTime())) {
      const first = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1))
      if (!earliest || first < earliest) earliest = first
    }

    // Sum all categories except investments
    let monthTotal = 0
    for (const [catId, amount] of Object.entries(categories)) {
      if (!investmentIds.includes(catId)) {
        monthTotal += Number(amount || 0)
      }
    }
    monthSum.set(monthKey, monthTotal)
  }

  // Generate continuous month keys from earliest to current (include zero months)
  const now = new Date()
  const currentFirst = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))
  const start = earliest ? new Date(Date.UTC(earliest.getUTCFullYear(), earliest.getUTCMonth(), 1)) : currentFirst
  const fmtKey = (d: Date) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-01`

  const monthKeys: string[] = []
  for (let d = new Date(start); d <= currentFirst; d = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1))) {
    monthKeys.push(fmtKey(d))
  }
  if (monthKeys.length === 0) monthKeys.push(fmtKey(currentFirst))

  const currentKey = fmtKey(currentFirst)

  // Completed months only (exclude the partial current month), most recent last
  const completedKeys = monthKeys.filter((k) => k !== currentKey)

  if (completedKeys.length > 0) {
    // Average over a trailing window of the last 6 completed months.
    // Excluding the current month avoids the day-1 run-rate spike (e.g. rent
    // paid on the 1st projecting to a full month); the trailing window keeps
    // the figure aligned with recent spending rather than all history.
    const windowKeys = completedKeys.slice(-6)
    let sum = 0
    for (const k of windowKeys) sum += monthSum.get(k) || 0
    return sum / windowKeys.length
  }

  // First-month case: no completed months yet, so project the current month
  // using run-rate (spend-so-far scaled to the full month).
  const daysInMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0)).getUTCDate()
  const elapsedDays = Math.max(1, now.getUTCDate())
  const spentSoFar = monthSum.get(currentKey) || 0
  return spentSoFar * (daysInMonth / elapsedDays)
})
const monthsRemaining = computed(() => {
  const monthly = avgMonthlyExpenses.value
  if (!monthly) return 0
  return (onBudgetNow.value || 0) / monthly
})

// TIA (Time in Account): naive proxy = (average on-budget balance during period) / (average monthly outflows / 30)
// For MVP we use current on-budget as a conservative placeholder; improve later with daily balances
const tiaDays = computed(() => {
  return tiaDaysState.value
})

// Replace naive TIA with FIFO-based per-category age calculation
const { computeTia, monthlyOutflows } = useCashflow()
const tiaDaysState = ref(0)
const refreshTia = async () => {
  tiaDaysState.value = await computeTia('max' as CashflowRange)
}
// Only run TIA once when opening cashflow tab (doesn't depend on range)
watch(activeTab, async (tab, oldTab) => {
  if (tab === 'cashflow' && oldTab !== 'cashflow') {
    await refreshTia()
  }
}, { immediate: false })

// ----- Cashflow chart builders -----
const cfIsDaily = computed(() => cashflowRange.value === '1m' || cashflowRange.value === '3m')
const cfLabels = computed<string[]>(() => {
  const tx = cfAllTxAll.value || []
  const fmtDay = (d: Date) => `${d.getMonth()+1}/${d.getDate()}`
  const fmtMonth = (d: Date) => d.toLocaleString('en-US', { month: 'short', year: 'numeric' })
  
  // Generate complete timeline for the selected range
  const generateTimeline = () => {
    const now = new Date()
    const timeline: { date: Date; key: string }[] = []

    if (cfIsDaily.value) {
      // For daily view, generate all days in the range (up to today, no future days)
      // Use local time, not UTC, so the chart updates at midnight local time
      const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())

      if (cashflowRange.value === '1m') {
        // Current month: day 1 through today
        const startDate = new Date(now.getFullYear(), now.getMonth(), 1)

        const current = new Date(startDate)
        while (current <= today) {
          const key = `${current.getFullYear()}-${String(current.getMonth()+1).padStart(2,'0')}-${String(current.getDate()).padStart(2,'0')}`
          timeline.push({ date: new Date(current), key })
          current.setDate(current.getDate() + 1)
        }
      } else if (cashflowRange.value === '3m') {
        // Last 3 months up to today
        const startDate = new Date(now.getFullYear(), now.getMonth() - 2, 1)

        const current = new Date(startDate)
        while (current <= today) {
          const key = `${current.getFullYear()}-${String(current.getMonth()+1).padStart(2,'0')}-${String(current.getDate()).padStart(2,'0')}`
          timeline.push({ date: new Date(current), key })
          current.setDate(current.getDate() + 1)
        }
      }
    } else {
      // For monthly view, generate all months in the range
      const startDate = new Date(now)
      if (cashflowRange.value === '1y') {
        startDate.setMonth(now.getMonth() - 11) // 12 months total
      } else if (cashflowRange.value === 'max') {
        // For max, we'll use the earliest transaction date or a reasonable default
        const earliestTx = tx.length > 0 ? new Date(Math.min(...tx.map(t => new Date(t.date).getTime()))) : new Date(now.getFullYear() - 1, now.getMonth(), 1)
        startDate.setTime(earliestTx.getTime())
        // Ensure we start from the beginning of the month
        startDate.setDate(1)
      }
      
      const current = new Date(startDate.getFullYear(), startDate.getMonth(), 1)
      // Include the current month even if it's not complete
      const endDate = new Date(now.getFullYear(), now.getMonth() + 1, 1) // First day of next month
      
      
      while (current < endDate) {
        const key = `${current.getFullYear()}-${String(current.getMonth()+1).padStart(2,'0')}`
        timeline.push({ date: new Date(current), key })
        current.setMonth(current.getMonth() + 1)
      }
    }
    
    return timeline
  }
  
  const timeline = generateTimeline()
  const map = new Map<string, { in: number; out: number; date: Date }>()
  
  
  // Initialize all timeline entries with zeros
  for (const { date, key } of timeline) {
    map.set(key, { in: 0, out: 0, date: new Date(date) })
  }
  
  // Add transaction data
  for (const t of tx) {
    if (isStartingBalanceTransaction(t)) continue
    // Parse transaction date in local timezone (not UTC) to match timeline buckets
    const d = new Date(t.date + 'T00:00:00')
    const key = cfIsDaily.value ? `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}` : `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`
    
    
    if (map.has(key)) {
      const row = map.get(key)!
      // Only include inflows to on-budget accounts
      if (t.transaction_type === 'inflow' && isOnBudgetAccountType(t.from_account?.account_type_id)) {
        row.in += Number(t.fiat_amount || t.amount || 0)
      }
      if (t.transaction_type === 'outflow') row.out += Number(t.amount || 0)
    }
    // Transfers/investments are excluded from this daily/monthly cash budget view
  }
  
  let entries = timeline.map(({ key }) => map.get(key)!).filter(Boolean)

  cfBarInflows.value = entries.map(e => e.in)
  cfBarOutflows.value = entries.map(e => -Math.abs(e.out))
  cfBuckets.value = entries
  return entries.map(e => (cfIsDaily.value ? fmtDay(e.date) : fmtMonth(new Date(Date.UTC(e.date.getUTCFullYear(), e.date.getUTCMonth(), 1)))))
})
// Use shallowRef for chart data arrays - we always replace entirely, no deep reactivity needed
const cfBarInflows = shallowRef<number[]>([])
const cfBarOutflows = shallowRef<number[]>([])
const cfBuckets = shallowRef<{ in: number; out: number; date: Date }[]>([])

// Helper function to get the first transaction date
const getFirstTransactionDate = () => {
  const tx = cfAllTxAll.value || []
  if (tx.length === 0) return null
  
  const nonStartingBalanceTx = tx.filter(t => !isStartingBalanceTransaction(t))
  if (nonStartingBalanceTx.length === 0) return null
  
  return new Date(Math.min(...nonStartingBalanceTx.map(t => new Date(t.date).getTime())))
}

const cfAvgIn = computed(() => {
  const firstTxDate = getFirstTransactionDate()
  if (!firstTxDate) return 0

  const now = new Date()

  if (cfIsDaily.value) {
    if (cashflowRange.value === '1m') {
      // For 1M: calculate daily average (for "Avg Daily Expenses")
      const vals = cfBarInflows.value

      let count = 0
      let sum = 0

      for (let i = 0; i < cfBuckets.value.length; i++) {
        const entryDate = cfBuckets.value[i]?.date
        if (!entryDate) continue

        // Only count days from first transaction to today (inclusive)
        if (entryDate >= firstTxDate && entryDate <= now) {
          sum += vals[i] || 0
          count++
        }
      }

      return count > 0 ? sum / count : 0
    } else {
      // For 3M: calculate MONTHLY average with run-rate projection for current month
      // Aggregate daily values into monthly buckets
      // Note: bucket dates are in LOCAL time, so use local time for all comparisons
      const currentMonthStart = new Date(now.getFullYear(), now.getMonth(), 1)
      const rangeStartMonth = new Date(now.getFullYear(), now.getMonth() - 2, 1)
      const firstTxMonthLocal = new Date(firstTxDate.getFullYear(), firstTxDate.getMonth(), 1)
      const startMonth = firstTxMonthLocal > rangeStartMonth ? firstTxMonthLocal : rangeStartMonth
      
      // Group daily inflows by month (using local time)
      const monthlyTotals = new Map<string, number>()
      const fmtMonthKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
      
      for (let i = 0; i < cfBuckets.value.length; i++) {
        const entry = cfBuckets.value[i]
        if (!entry?.date) continue
        const monthKey = fmtMonthKey(entry.date)
        monthlyTotals.set(monthKey, (monthlyTotals.get(monthKey) || 0) + (cfBarInflows.value[i] || 0))
      }
      
      // Generate month keys from start to current
      const monthKeys: string[] = []
      for (let d = new Date(startMonth); d <= currentMonthStart; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) {
        monthKeys.push(fmtMonthKey(d))
      }
      
      const currentKey = fmtMonthKey(currentMonthStart)
      const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()
      const elapsedDays = Math.max(1, now.getDate())
      
      // Sum completed months and project current month
      let sum = 0
      let count = 0
      for (const key of monthKeys) {
        const monthTotal = monthlyTotals.get(key) || 0
        if (key === currentKey) {
          // Project current month using run-rate
          sum += elapsedDays > 0 ? (monthTotal * (daysInMonth / elapsedDays)) : monthTotal
        } else {
          sum += monthTotal
        }
        count++
      }
      
      return count > 0 ? sum / count : 0
    }
  } else {
    // For monthly view (1Y, Max): only count months >= first transaction month
    // Apply run-rate projection for current month
    // Note: bucket dates are in LOCAL time, so use local time for comparison
    const firstTxMonthLocal = new Date(firstTxDate.getFullYear(), firstTxDate.getMonth(), 1)
    const validBuckets = cfBuckets.value.filter(b => {
      if (!b || !b.date) return false
      const bucketMonth = new Date(b.date.getFullYear(), b.date.getMonth(), 1)
      return bucketMonth >= firstTxMonthLocal
    })
    if (validBuckets.length === 0) return 0

    // Use local time for current month comparison
    const currentMonthStart = new Date(now.getFullYear(), now.getMonth(), 1)
    const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()
    const elapsedDays = Math.max(1, now.getDate())

    let sum = 0
    for (const b of validBuckets) {
      const bucketMonth = new Date(b.date.getFullYear(), b.date.getMonth(), 1)
      if (bucketMonth.getTime() === currentMonthStart.getTime()) {
        // Project current month using run-rate
        sum += elapsedDays > 0 ? (b.in * (daysInMonth / elapsedDays)) : b.in
      } else {
        sum += b.in
      }
    }
    return sum / validBuckets.length
  }
})

const cfAvgOut = computed(() => {
  const firstTxDate = getFirstTransactionDate()
  if (!firstTxDate) return 0

  const now = new Date()

  if (cfIsDaily.value) {
    if (cashflowRange.value === '1m') {
      // For 1M: calculate daily average (for "Avg Daily Expenses")
      const vals = cfBarOutflows.value.map(v => -v)

      let count = 0
      let sum = 0

      for (let i = 0; i < cfBuckets.value.length; i++) {
        const entryDate = cfBuckets.value[i]?.date
        if (!entryDate) continue

        // Only count days from first transaction to today (inclusive)
        if (entryDate >= firstTxDate && entryDate <= now) {
          sum += vals[i] || 0
          count++
        }
      }

      return count > 0 ? sum / count : 0
    } else {
      // For 3M: calculate MONTHLY average with run-rate projection for current month
      // Aggregate daily outflows into monthly buckets
      // Note: bucket dates are in LOCAL time, so use local time for all comparisons
      const currentMonthStart = new Date(now.getFullYear(), now.getMonth(), 1)
      const rangeStartMonth = new Date(now.getFullYear(), now.getMonth() - 2, 1)
      const firstTxMonthLocal = new Date(firstTxDate.getFullYear(), firstTxDate.getMonth(), 1)
      const startMonth = firstTxMonthLocal > rangeStartMonth ? firstTxMonthLocal : rangeStartMonth
      
      // Group daily outflows by month (using local time, convert negative values to positive)
      const monthlyTotals = new Map<string, number>()
      const fmtMonthKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
      
      for (let i = 0; i < cfBuckets.value.length; i++) {
        const entry = cfBuckets.value[i]
        if (!entry?.date) continue
        const monthKey = fmtMonthKey(entry.date)
        // cfBarOutflows contains negative values, so negate to get positive outflows
        monthlyTotals.set(monthKey, (monthlyTotals.get(monthKey) || 0) + Math.abs(cfBarOutflows.value[i] || 0))
      }
      
      // Generate month keys from start to current
      const monthKeys: string[] = []
      for (let d = new Date(startMonth); d <= currentMonthStart; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) {
        monthKeys.push(fmtMonthKey(d))
      }
      
      const currentKey = fmtMonthKey(currentMonthStart)
      const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()
      const elapsedDays = Math.max(1, now.getDate())
      
      // Sum completed months and project current month
      let sum = 0
      let count = 0
      for (const key of monthKeys) {
        const monthTotal = monthlyTotals.get(key) || 0
        if (key === currentKey) {
          // Project current month using run-rate
          sum += elapsedDays > 0 ? (monthTotal * (daysInMonth / elapsedDays)) : monthTotal
        } else {
          sum += monthTotal
        }
        count++
      }
      
      return count > 0 ? sum / count : 0
    }
  } else {
    // For monthly view (1Y, Max): only count months >= first transaction month
    // Apply run-rate projection for current month
    // Note: bucket dates are in LOCAL time, so use local time for comparison
    const firstTxMonthLocal = new Date(firstTxDate.getFullYear(), firstTxDate.getMonth(), 1)
    const validBuckets = cfBuckets.value.filter(b => {
      if (!b || !b.date) return false
      const bucketMonth = new Date(b.date.getFullYear(), b.date.getMonth(), 1)
      return bucketMonth >= firstTxMonthLocal
    })
    if (validBuckets.length === 0) return 0

    // Use local time for current month comparison
    const currentMonthStart = new Date(now.getFullYear(), now.getMonth(), 1)
    const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()
    const elapsedDays = Math.max(1, now.getDate())

    let sum = 0
    for (const b of validBuckets) {
      const bucketMonth = new Date(b.date.getFullYear(), b.date.getMonth(), 1)
      if (bucketMonth.getTime() === currentMonthStart.getTime()) {
        // Project current month using run-rate
        sum += elapsedDays > 0 ? (b.out * (daysInMonth / elapsedDays)) : b.out
      } else {
        sum += b.out
      }
    }
    return sum / validBuckets.length
  }
})

const cfAvgNet = computed(() => cfAvgIn.value - cfAvgOut.value)

// Display logic for different time ranges
const showNetIncomeTotal = computed(() => cashflowRange.value === '1m')
const showMonthlyAverages = computed(() => cashflowRange.value !== '1m')

// Total net income for 1M range
const cfNetIncomeTotal = computed(() => {
  if (!showNetIncomeTotal.value) return 0
  return cfNet.value
})

// Monthly averages for 3M+ ranges
const cfMonthlyAvgNet = computed(() => {
  if (!showMonthlyAverages.value) return 0
  return cfAvgNet.value
})

const cfMonthlyAvgIn = computed(() => {
  if (!showMonthlyAverages.value) return 0
  return cfAvgIn.value
})

const cfMonthlyAvgOut = computed(() => {
  if (!showMonthlyAverages.value) return 0
  return cfAvgOut.value
})

// Convert monthly summary data to rows for display
const cfMonthlyRows = computed(() => {
  const labelFor = (monthStr: string) => {
    const d = new Date(monthStr + 'T00:00:00Z')
    return d.toLocaleString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' })
  }

  const rows = cfMonthlySummary.value.map(m => ({
    label: labelFor(m.month),
    in: Number(m.total_in),
    out: Number(m.total_out),
    net: Number(m.total_in) - Number(m.total_out)
  }))

  // Calculate deltas in chronological order (oldest to newest)
  const rowsWithDelta = rows.map((r, i) => ({ ...r, delta: i === 0 ? 0 : r.net - rows[i - 1].net }))

  // Reverse to show newest month first
  return rowsWithDelta.reverse()
})

// ----- Achievements state -----
const {
  isLoading: achievementsLoading,
  initialize: initializeAchievements,
  toggleStarred: toggleAchievementStarred,
  checkAchievements,
  getFilteredAchievements
} = useAchievements()

const achievementsFilter = ref<AchievementFilter>('all')
const achievementsStarredOnly = ref(false)
const lastAchievementCheck = ref<Date | null>(null)
const ACHIEVEMENT_CACHE_TTL = 5 * 60 * 1000 // 5 minutes

const filteredAchievements = computed(() => {
  return getFilteredAchievements(achievementsFilter.value, achievementsStarredOnly.value)
})

const toggleAchievementStar = async (achievementId: string) => {
  await toggleAchievementStarred(achievementId)
}

// Get prerequisite achievement ID for an achievement
const getPrerequisiteAchievementId = (achievement: any): string | undefined => {
  if (!achievement.progress?.prerequisiteName) return undefined
  
  // Find the prerequisite achievement by name
  const prerequisite = filteredAchievements.value.find(a => a.name === achievement.progress.prerequisiteName)
  return prerequisite?.id
}

// Get prerequisite achievement progress
const getPrerequisiteProgress = (achievement: any): { percentage: number } | undefined => {
  if (!achievement.progress?.prerequisiteName) return undefined
  
  // Find the prerequisite achievement by name
  const prerequisite = filteredAchievements.value.find(a => a.name === achievement.progress.prerequisiteName)
  if (!prerequisite) return undefined
  
  const prereqProgress = prerequisite.progress?.percentage || 0
  
  // Store prerequisite progress in the achievement's progress for sorting
  if (achievement.progress) {
    achievement.progress.prerequisiteProgressPercentage = prereqProgress
  }
  
  return {
    percentage: prereqProgress
  }
}

// Scroll to achievement and highlight it
const scrollToAchievement = (achievementId: string) => {
  nextTick(() => {
    const element = document.getElementById(`achievement-${achievementId}`)
    if (element) {
      element.scrollIntoView({ behavior: 'smooth', block: 'center' })
      
      // Add highlight class temporarily
      element.classList.add('achievement-highlighted')
      
      // Remove highlight when mouse moves
      const removeHighlight = () => {
        element.classList.remove('achievement-highlighted')
        document.removeEventListener('mousemove', removeHighlight)
      }
      document.addEventListener('mousemove', removeHighlight, { once: true })
    }
  })
}

// Compute daily transaction streak ending today (UTC) - counts a day if user has at least 1 tx
const computeTransactionStreak = async (): Promise<number> => {
  if (!auth.user) return 0
  // Look back sufficiently (30 days is plenty for 10-day goal)
  const today = new Date()
  const from = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - 30))

  let data: Array<{ date: string; payee?: string | null; payee_encrypted?: string }> | null = null
  try {
    data = await supabaseRequest<Array<{ date: string; payee?: string | null; payee_encrypted?: string }>>(
      client => client
        .from('transactions')
        .select('id, date, payee_encrypted')
        .eq('user_id', auth.user!.id)  // EXPLICIT user filter
        .gte('date', from.toISOString())
        .order('date', { ascending: false }),
      { context: 'statistics.transactionStreak', retries: 1 }
    )

    // Decrypt results
    if (data && data.length > 0) {
      try {
        const fieldsToDecrypt: EncryptableField[] = ['payee']
        data = await encryption.decryptBatch(
          data as unknown as Record<string, unknown>[],
          fieldsToDecrypt,
          auth.user!.id
        ) as unknown as typeof data
      } catch (e) {
        console.error('[Statistics] Failed to decrypt transaction streak payees:', e)
      }
    }
  } catch (error) {
    return 0
  }

  const daysWithTx = new Set<string>()
  for (const t of (data || [])) {
    // Ignore starting balance rows
    const isSb = String(t.payee || '').toLowerCase() === 'starting balance'
    if (isSb) continue
    const d = new Date(t.date)
    const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`
    daysWithTx.add(key)
  }
  // Count consecutive days ending today
  let streak = 0
  const cursor = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()))
  while (streak < 31) {
    const key = `${cursor.getUTCFullYear()}-${String(cursor.getUTCMonth() + 1).padStart(2, '0')}-${String(cursor.getUTCDate()).padStart(2, '0')}`
    if (!daysWithTx.has(key)) break
    streak += 1
    cursor.setUTCDate(cursor.getUTCDate() - 1)
  }
  return streak
}

// Build user stats for achievement progress
const buildUserStats = async () => {
  if (!auth.user) return {}

  // Fetch user_stats from database (O(1) lookup for materialized stats)
  let userStatsData: any = null
  try {
    userStatsData = await supabaseRequest<any>(
      client => client
        .from('user_stats')
        .select('*')
        .eq('user_id', auth.user!.id)
        .single(),
      { context: 'statistics.userStats', retries: 1 }
    )
  } catch (err) {
    console.warn('Could not fetch user_stats, will use fallback values', err)
  }

  // Calculate current stats from live data
  const transactionStreak = await computeTransactionStreak()
  const totalNetWorth = Number(liveNetWorth.value || 0)

  // Calculate investment allocation and asset classes
  const accs = accounts.value || []
  let investments = 0
  const assetClasses = new Set()

  for (const a of accs) {
    const t = accountTypes.value.find(tt => tt.id === a.account_type_id)
    const cat = t?.category || a.account_type?.category
    const v = Number(a.current_balance_fiat || 0)

    // Track investment allocation and asset classes (only 4: stocks, crypto, commodities, forex)
    if (cat && ['stocks','crypto','commodities','forex'].includes(cat)) {
      investments += v
      if (v > 0) assetClasses.add(cat)
    }
  }

  const investmentAllocation = totalNetWorth > 0 ? Math.max(0, Math.min(1, investments / totalNetWorth)) : 0

  // Get portfolio returns percentage from existing allTimePct computed
  const portfolioReturnsPct = (allTimePct.value || 0) * 100 // Convert to percentage

  // Calculate monthly portfolio P/L from portfolio metrics
  let maxMonthlyPortfolioPnl = Number(userStatsData?.max_monthly_portfolio_pnl || 0)
  let minMonthlyPortfolioPnl = Number(userStatsData?.min_monthly_portfolio_pnl || 0)
  
  // If portfolio metrics are available, check current month and update if needed
  if (monthlyPerformance.value && monthlyPerformance.value.length > 0) {
    const monthlyPnl = monthlyPerformance.value
      .map(m => Number(m.pnl || 0))
      .filter(pnl => !isNaN(pnl))
    
    if (monthlyPnl.length > 0) {
      const maxPnl = Math.max(...monthlyPnl)
      const minPnl = Math.min(...monthlyPnl)
      maxMonthlyPortfolioPnl = Math.max(maxMonthlyPortfolioPnl, maxPnl)
      minMonthlyPortfolioPnl = Math.min(minMonthlyPortfolioPnl, minPnl)
    }
  }

  return {
    // Basic counts (live calculation - always current)
    accountCount: accounts.value?.length || 0,
    categoryCount: budgetCategories.value?.length || 0,
    transactionStreak,
    netWorth: totalNetWorth,
    investmentAllocation,
    assetClassCount: assetClasses.size,

    // Stats from user_stats table (materialized for performance)
    totalTransactions: userStatsData?.total_transactions || 0,
    maxTransactionsPerDay: userStatsData?.max_transactions_per_day || 0,
    maxTransactionsPerMonth: userStatsData?.max_transactions_per_month || 0,
    maxMonthlyNetWorthGrowth: Number(userStatsData?.max_monthly_net_worth_growth || 0),
    daysWithInvestments: userStatsData?.days_with_investments || 0,
    maxMonthlyPortfolioPnl,
    minMonthlyPortfolioPnl,

    // Portfolio returns (from existing computed)
    portfolioReturnsPct,

    // TODO: Calculate net worth growth streak from snapshots
    netWorthGrowthStreak: 0,
    // TODO: Calculate inflow to expense ratio from cashflow
    inflowToExpenseRatio: 0
  }
}

// ----- Overview state -----
import { registerables } from 'chart.js'
import 'chartjs-adapter-date-fns'
import { useBudgetStore } from '@/stores/budget'

// Register Chart.js components for mini chart only
ChartJS.register(...registerables)

// Custom tooltip positioner for Spending Trends: center vertically on hovered bar segment
;(Tooltip as any).positioners.centerSegment = function(items: any[]) {
  if (!items || items.length === 0) return false as any
  const el: any = items[0]?.element
  if (!el) return false as any
  // Use animated props if available for smoothness
  const props = el.getProps ? el.getProps(['x', 'y', 'base'], true) : el
  const x = props?.x ?? el.x
  const yTop = props?.y ?? el.y
  const yBase = props?.base ?? el.base
  if (typeof x !== 'number' || typeof yTop !== 'number' || typeof yBase !== 'number') return false as any
  const y = (yTop + yBase) / 2
  return { x, y }
}

const budgetStore = useBudgetStore()
const overviewMonth = ref<Date>(new Date())
const overviewLoading = ref(false)
const overviewLastRefreshTime = ref(0)
const auth = useAuthStore()

const overviewMonthLabel = computed(() => {
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  return months[overviewMonth.value.getMonth()]
})

const overviewYearLabel = computed(() => overviewMonth.value.getFullYear().toString())

const isCurrentMonth = computed(() => {
  const now = new Date()
  return overviewMonth.value.getMonth() === now.getMonth() && 
         overviewMonth.value.getFullYear() === now.getFullYear()
})

// Minimum month allowed based on user's account creation date
const minOverviewMonth = computed<Date | null>(() => {
  const createdAt = auth.user?.created_at
  if (!createdAt) return null
  const d = new Date(createdAt)
  if (isNaN(d.getTime())) return null
  return new Date(d.getFullYear(), d.getMonth(), 1)
})

const isAtMinOverviewMonth = computed(() => {
  const min = minOverviewMonth.value
  if (!min) return false
  const ov = new Date(overviewMonth.value.getFullYear(), overviewMonth.value.getMonth(), 1)
  return ov.getTime() <= min.getTime()
})

const changeOverviewMonth = async (delta: number) => {
  const newMonth = new Date(overviewMonth.value)
  newMonth.setMonth(newMonth.getMonth() + delta)
  
  // Don't allow going into the future
  const now = new Date()
  if (newMonth > now) return
  
  // Don't allow going before the user's account creation month
  const min = minOverviewMonth.value
  if (min) {
    const firstOfNew = new Date(newMonth.getFullYear(), newMonth.getMonth(), 1)
    if (firstOfNew < min) {
      overviewMonth.value = new Date(min)
      await refreshOverview()
      return
    }
  }
  
  overviewMonth.value = newMonth
  await refreshOverview()
}

// Overview metrics
const overviewIncome = ref(0)
const overviewInvestmentGains = ref(0)
const overviewInflows = computed(() => overviewIncome.value + overviewInvestmentGains.value)
const overviewOutflows = ref(0)
const overviewActualNetIncome = computed(() => overviewIncome.value - overviewOutflows.value)
const overviewNetIncome = computed(() => overviewInflows.value - overviewOutflows.value)
const overviewAssets = ref(0)
const overviewDebts = ref(0)
const overviewStartOfMonthCash = ref(0) // Non-investment balance at month start (for reference/debugging)

// Investment performance metrics
const overviewInvestmentReturnPct = ref(0)
const overviewInvestmentsByClass = ref<Array<{ label: string; value: number }>>([])
const overviewInvestmentsChartData = ref<any>({ labels: [], datasets: [] })
const isInvestmentPLLoading = ref(true) // Loading state for P/L (shows spinner)

// SessionStorage cache for P/L data (instant display on reload)
const PL_CACHE_KEY = 'finzen.overview.pl.v1'
const PL_CACHE_TTL = 5 * 60 * 1000 // 5 minutes

interface PLCacheData {
  timestamp: number
  monthKey: string
  investmentGains: number
  investmentReturnPct: number
  investmentsByClass: Array<{ label: string; value: number }>
}

function readPLCache(): PLCacheData | null {
  try {
    const raw = sessionStorage.getItem(PL_CACHE_KEY)
    if (!raw) return null
    const data = JSON.parse(raw) as PLCacheData
    if (Date.now() - data.timestamp > PL_CACHE_TTL) {
      sessionStorage.removeItem(PL_CACHE_KEY)
      return null
    }
    return data
  } catch {
    return null
  }
}

function writePLCache(data: Omit<PLCacheData, 'timestamp'>) {
  try {
    sessionStorage.setItem(PL_CACHE_KEY, JSON.stringify({
      ...data,
      timestamp: Date.now()
    }))
  } catch {}
}
const overviewInvestmentsHoveredIndex = ref<number | null>(null)
const overviewInvestmentsLabelHitAreas = ref<Array<{ idx: number; x: number; y: number; width: number; height: number }>>([])

// Custom plugin for investment returns chart labels (value + asset class above/below bars)
const overviewInvestmentsLabelsPlugin: Plugin<'bar'> = {
  id: 'overviewInvestmentsLabels',
  beforeDatasetsDraw(chart) {
    // Fill entire canvas to hide any grid lines or borders
    const { ctx, chartArea, width, height } = chart
    if (!chartArea) return
    
    ctx.save()
    ctx.fillStyle = isDarkMode.value ? '#1b1b1b' : '#ececec'
    // Fill entire canvas area to cover any lines outside chartArea too
    ctx.fillRect(0, 0, width, height)
    
    // Draw zero line across full width (not limited to chartArea)
    const yScale = chart.scales.y
    if (yScale) {
      const zeroY = yScale.getPixelForValue(0)
      if (zeroY >= chartArea.top && zeroY <= chartArea.bottom) {
        ctx.strokeStyle = isDarkMode.value ? 'rgba(156, 163, 175, 0.3)' : 'rgba(156, 163, 175, 0.4)'
        ctx.lineWidth = 1
        ctx.beginPath()
        ctx.moveTo(0, zeroY)
        ctx.lineTo(width, zeroY)
        ctx.stroke()
      }
    }
    ctx.restore()
  },
  afterDatasetsDraw(chart) {
    const { ctx } = chart
    const dataset = chart.data.datasets?.[0]
    if (!dataset || !Array.isArray(dataset.data)) return
    const labels = chart.data.labels || []
    const meta = chart.getDatasetMeta(0)
    const hoveredIdx = overviewInvestmentsHoveredIndex.value

    ctx.save()
    ctx.textAlign = 'center'
    ctx.font = '600 11px Montserrat, sans-serif'
    const lineGap = 14
    const defaultColor = isDarkMode.value ? '#9ca3af' : '#6b7280'
    const highlightColor = isDarkMode.value ? '#ffffff' : '#000000'
    
    // Build hit areas for label hover detection
    const hitAreas: Array<{ idx: number; x: number; y: number; width: number; height: number }> = []

    dataset.data.forEach((raw, idx) => {
      const element: any = meta.data?.[idx]
      if (!element || typeof raw !== 'number' || !isFinite(raw)) return

      const props = element.getProps ? element.getProps(['x', 'y', 'base'], true) : element
      const x = props?.x ?? element.x ?? 0
      const y = props?.y ?? element.y ?? 0
      const base = props?.base ?? element.base ?? y
      const barTop = Math.min(y, base)
      const barBottom = Math.max(y, base)
      const isPositive = raw >= 0

      const valueText = formatCurrency(raw)
      const label = String(labels[idx] ?? '')

      // Measure text widths for hit area
      const valueWidth = ctx.measureText(valueText).width
      const labelWidth = ctx.measureText(label).width
      const maxWidth = Math.max(valueWidth, labelWidth) + 16
      
      // Use highlight color if this bar is hovered
      ctx.fillStyle = idx === hoveredIdx ? highlightColor : defaultColor

      if (isPositive) {
        // For positive: value on top, then label below it, both above the bar
        const valueY = barTop - 22
        const labelY = valueY + lineGap
        ctx.fillText(valueText, x, valueY)
        ctx.fillText(label, x, labelY)
        // Hit area covers both lines of text
        hitAreas.push({ idx, x: x - maxWidth / 2, y: valueY - 10, width: maxWidth, height: lineGap + 16 })
      } else {
        // For negative: label below bar, then value below that
        const labelY = barBottom + 16
        const valueY = labelY + lineGap
        ctx.fillText(label, x, labelY)
        ctx.fillText(valueText, x, valueY)
        // Hit area covers both lines of text
        hitAreas.push({ idx, x: x - maxWidth / 2, y: labelY - 10, width: maxWidth, height: lineGap + 16 })
      }
    })
    
    overviewInvestmentsLabelHitAreas.value = hitAreas

    ctx.restore()
  },
  afterEvent(chart, args) {
    const event = args.event
    
    // Reset hover when mouse leaves chart area
    if (event.type === 'mouseout') {
      if (overviewInvestmentsHoveredIndex.value !== null) {
        overviewInvestmentsHoveredIndex.value = null
        chart.setActiveElements([])
        chart.draw()
      }
      return
    }
    
    // Check if mouse is over any label hit area
    if (event.type === 'mousemove') {
      const x = event.x
      const y = event.y
      if (x == null || y == null) return
      
      for (const area of overviewInvestmentsLabelHitAreas.value) {
        if (x >= area.x && x <= area.x + area.width && y >= area.y && y <= area.y + area.height) {
          if (overviewInvestmentsHoveredIndex.value !== area.idx) {
            overviewInvestmentsHoveredIndex.value = area.idx
            // Set the bar as active to trigger its hover styling
            chart.setActiveElements([{ datasetIndex: 0, index: area.idx }])
            chart.draw()
          }
          return
        }
      }
    }
  }
}

const overviewInvestmentsChartOptions = computed(() => {
  return {
    responsive: true,
    maintainAspectRatio: false,
    animation: false as const,
    layout: {
      padding: { top: 40, bottom: 40, left: 24, right: 24 }
    },
    onHover: (_event: any, elements: any[]) => {
      overviewInvestmentsHoveredIndex.value = elements.length > 0 ? elements[0].index : null
    },
    plugins: {
      legend: { display: false },
      tooltip: { enabled: false }
    },
    scales: {
      x: {
        display: false,
        grid: {
          display: false,
          drawOnChartArea: false,
          drawTicks: false
        },
        border: { display: false },
        ticks: { display: false }
      },
      y: {
        display: false,
        grid: {
          display: false,
          drawOnChartArea: false,
          drawTicks: false
        },
        border: { display: false },
        ticks: { display: false }
      }
    }
  }
})

// Daily spending data
const overviewDailySpendingData = ref<any>({ labels: [], datasets: [] })
const overviewDailySpendingAvg = ref(0)

// Plugin to draw average line (and hide gridlines by filling background)
const overviewDailySpendingAvgLinePlugin = {
  id: 'overviewDailySpendingAvgLine',
  beforeDatasetsDraw(chart: any) {
    // Fill the chart area to hide grid lines but keep x-axis visible
    const { ctx, chartArea } = chart
    if (!chartArea) return

    ctx.save()
    ctx.fillStyle = isDarkMode.value ? '#1b1b1b' : '#ececec'
    // Fill chart area - extra pixels on top/left/right but NOT bottom to preserve x-axis line
    ctx.fillRect(chartArea.left - 2, chartArea.top - 2, chartArea.right - chartArea.left + 4, chartArea.bottom - chartArea.top + 2)

    // Draw average line
    const avgValue = overviewDailySpendingAvg.value
    if (avgValue > 0) {
      const yScale = chart.scales.y
      if (yScale) {
        const avgY = yScale.getPixelForValue(avgValue)
        if (avgY >= chartArea.top && avgY <= chartArea.bottom) {
          // Draw the dashed line
          ctx.strokeStyle = isDarkMode.value ? 'rgba(156, 163, 175, 0.4)' : 'rgba(156, 163, 175, 0.5)'
          ctx.lineWidth = 1
          ctx.setLineDash([4, 4])
          ctx.beginPath()
          ctx.moveTo(chartArea.left, avgY)
          ctx.lineTo(chartArea.right, avgY)
          ctx.stroke()

          // Draw "avg" label on the right, slightly above the line
          ctx.setLineDash([])
          ctx.fillStyle = isDarkMode.value ? 'rgba(156, 163, 175, 0.6)' : 'rgba(107, 114, 128, 0.6)'
          ctx.font = '9px Montserrat, sans-serif'
          ctx.textAlign = 'right'
          ctx.textBaseline = 'bottom'
          ctx.fillText('Ø', chartArea.right - 4, avgY - 3)
        }
      }
    }
    ctx.restore()
  }
}

// External tooltip renderer for daily spending chart (no border, with shadow)
let dailySpendingTooltipEl: HTMLDivElement | null = null
let dailySpendingMouseMoveHandler: ((e: MouseEvent) => void) | null = null
let dailySpendingMobileCleanup: (() => void) | null = null

const renderDailySpendingTooltip = (context: any) => {
  const { chart, tooltip } = context
  
  // Create tooltip element on first call
  if (!dailySpendingTooltipEl) {
    dailySpendingTooltipEl = document.createElement('div')
    dailySpendingTooltipEl.style.position = 'fixed'
    dailySpendingTooltipEl.style.pointerEvents = 'none'
    dailySpendingTooltipEl.style.zIndex = '9999'
    dailySpendingTooltipEl.style.transition = 'opacity 0.1s ease'
    document.body.appendChild(dailySpendingTooltipEl)
  }
  
  const el = dailySpendingTooltipEl
  const canvas = chart.canvas as HTMLCanvasElement
  
  // Hide if no tooltip
  if (tooltip.opacity === 0) {
    el.style.opacity = '0'
    // Remove mousemove listener when tooltip hides
    if (dailySpendingMouseMoveHandler) {
      canvas.removeEventListener('mousemove', dailySpendingMouseMoveHandler)
      dailySpendingMouseMoveHandler = null
    }
    // Cleanup mobile dismiss handlers when tooltip hides
    if (dailySpendingMobileCleanup) {
      dailySpendingMobileCleanup()
      dailySpendingMobileCleanup = null
    }
    return
  }
  
  const isDark = document.documentElement.classList.contains('dark')
  const bg = isDark ? 'rgba(40, 40, 40, 0.95)' : 'rgba(255, 255, 255, 0.95)'
  const titleColor = isDark ? '#a1a1aa' : '#6b7280'
  const bodyColor = isDark ? '#f4f4f5' : '#111827'
  
  // Get title from dataPoints
  let title = ''
  if (tooltip.dataPoints && tooltip.dataPoints.length > 0) {
    const dayNum = parseInt(tooltip.dataPoints[0].label, 10)
    const month = overviewMonth.value.getMonth() + 1
    const year = overviewMonth.value.getFullYear()
    const dd = String(dayNum).padStart(2, '0')
    const mm = String(month).padStart(2, '0')
    title = `${dd}.${mm}.${year}`
  }
  
  // Get body value
  const bodyValue = tooltip.dataPoints?.[0]?.parsed?.y ?? 0
  const bodyText = formatCurrency(bodyValue)
  
  el.style.background = bg
  el.style.border = 'none'
  el.style.borderRadius = '8px'
  el.style.boxShadow = isDark
    ? '0 10px 30px rgba(0,0,0,0.45)'
    : '0 10px 30px rgba(0,0,0,0.12)'
  el.style.padding = '6px 6px'
  el.style.minWidth = '80px'
  el.style.opacity = '1'
  el.style.fontFamily = 'Montserrat, sans-serif'
  el.style.fontSize = '12px'
  el.style.lineHeight = '1.45'
  el.style.color = bodyColor
  el.style.textAlign = 'center'
  
  // Clear existing content
  el.innerHTML = ''

  // Add title
  const titleDiv = document.createElement('div')
  titleDiv.style.marginBottom = '2px'
  titleDiv.style.color = titleColor
  titleDiv.style.fontWeight = '500'
  titleDiv.style.fontSize = '11px'
  titleDiv.textContent = title
  el.appendChild(titleDiv)

  // Add body text
  const bodyDiv = document.createElement('div')
  bodyDiv.style.fontWeight = '600'
  bodyDiv.style.fontSize = '13px'
  bodyDiv.textContent = bodyText
  el.appendChild(bodyDiv)
  
  const rect = canvas.getBoundingClientRect()
  const tooltipX = rect.left + (tooltip.caretX || 0)
  
  // Initial position
  const mouseY = chart._lastEvent?.y ?? (tooltip.caretY || 0)
  el.style.left = `${tooltipX}px`
  el.style.top = `${rect.top + mouseY - 24}px`
  el.style.transform = 'translate(-50%, -50%)'
  
  // Set up mousemove listener for real-time Y tracking
  if (!dailySpendingMouseMoveHandler) {
    dailySpendingMouseMoveHandler = (e: MouseEvent) => {
      if (dailySpendingTooltipEl && dailySpendingTooltipEl.style.opacity !== '0') {
        dailySpendingTooltipEl.style.top = `${e.clientY - 24}px`
      }
    }
    canvas.addEventListener('mousemove', dailySpendingMouseMoveHandler)
  }

  // Setup mobile tooltip dismiss behavior
  if (dailySpendingMobileCleanup) {
    dailySpendingMobileCleanup()
    dailySpendingMobileCleanup = null
  }

  const dismissTooltip = () => {
    if (chart && chart.tooltip) {
      const tooltip = chart.tooltip as any
      tooltip.setActiveElements([], { x: 0, y: 0 })
      chart.update('none')
    }
  }

  dailySpendingMobileCleanup = setupMobileTooltipDismiss(
    el,
    canvas,
    dismissTooltip
  )
}

const overviewDailySpendingOptions = computed(() => {
  const isDark = isDarkMode.value
  return {
    responsive: true,
    maintainAspectRatio: false,
    animation: false as const,
    plugins: {
      legend: { display: false },
      tooltip: {
        enabled: false,
        external: renderDailySpendingTooltip,
        backgroundColor: isDark ? 'rgba(40, 40, 40, 0.95)' : 'rgba(255, 255, 255, 0.95)',
        titleColor: isDark ? '#a1a1aa' : '#6b7280',
        bodyColor: isDark ? '#f4f4f5' : '#111827',
        padding: 12,
        cornerRadius: 8,
        displayColors: false,
        titleFont: { family: 'Montserrat', size: 11, weight: 500 },
        bodyFont: { family: 'Montserrat', size: 13, weight: 600 }
      }
    },
    layout: {
      padding: {
        top: 18
      }
    },
    elements: {
      bar: {
        borderWidth: 0
      }
    },
    scales: {
      x: {
        display: true,
        grid: { display: false },
        border: {
          display: true,
          width: 1
        },
        ticks: {
          color: isDark ? '#9ca3af' : '#6b7280',
          font: {
            family: 'Montserrat',
            size: 10
          },
          padding: 12,
          autoSkip: false,
          maxRotation: 0,
          callback: (value: unknown, index: number, ticks: any[]): string => {
            const totalTicks = ticks.length
            const middleIndex = Math.floor(totalTicks / 2)
            const lastIndex = totalTicks - 1

            // Only show labels for first, middle, and last
            if (index !== 0 && index !== middleIndex && index !== lastIndex) {
              return ''
            }

            // Get the day number (labels are stored as strings like "1", "2", etc.)
            const dayNum = (typeof value === 'number' || typeof value === 'string') ? String(value) : ''

            // Get month abbreviation from overviewMonthLabel
            const monthAbbr = overviewMonthLabel.value || ''

            return `${monthAbbr} ${dayNum}`
          }
        }
      },
      y: {
        display: false,
        grid: { display: false },
        border: { display: false },
        ticks: { display: false }
      }
    }
  }
})

// Spending trends data
const overviewSpendingTotal = ref(0)
const overviewSpendingPrevTotal = ref(0)
const overviewPrevMonthLabel = ref('')
const overviewSpendingTrendsData = ref<any>({ labels: [], datasets: [] })

// Inline plugin to draw totals above each stacked bar (overview spending trends only)
const overviewSpendingTrendsInlinePlugin = {
  id: 'overviewSpendingTrendsInline',
  beforeDatasetsDraw(chart: any) {
    // Fill the chart area to hide grid lines but keep x-axis visible
    const { ctx, chartArea } = chart
    if (!chartArea) return

    ctx.save()
    ctx.fillStyle = isDarkMode.value ? '#1b1b1b' : '#ececec'
    // Fill chart area - extra pixels on top/left/right but NOT bottom to preserve x-axis line
    ctx.fillRect(chartArea.left - 2, chartArea.top - 2, chartArea.right - chartArea.left + 4, chartArea.bottom - chartArea.top + 2)
    ctx.restore()
  },
  afterDatasetsDraw(chart: any) {
    const ctx = chart?.ctx
    const datasets = chart?.data?.datasets || []
    const metas = datasets
      .map((_: any, i: number) => chart.getDatasetMeta(i))
      .filter((m: any) => !m.hidden)
    if (!ctx || !metas.length) return

    ctx.save()
    ctx.fillStyle = isDarkMode.value ? '#9ca3af' : '#6b7280' // gray-400 / gray-500
    ctx.textAlign = 'center'
    ctx.textBaseline = 'bottom'
    ctx.font = '600 11px Montserrat, sans-serif'

    const numBars = metas[0].data.length
    for (let i = 0; i < numBars; i++) {
      const x = metas[0].data[i]?.x
      if (x == null) continue
      let topY = Infinity
      let total = 0
      for (let j = 0; j < metas.length; j++) {
        const elem: any = metas[j].data[i]
        const val = Number(datasets[j]?.data?.[i] ?? 0)
        if (isFinite(val)) total += val
        if (elem && typeof elem.y === 'number') topY = Math.min(topY, elem.y)
      }
      if (!isFinite(topY)) continue
      const label = formatCurrency(total)
      ctx.fillText(label, x, topY - 6)
    }
    ctx.restore()

    // Draw category labels inside each stacked segment (if there is room)
    ctx.save()
    ctx.textAlign = 'left'
    ctx.textBaseline = 'top'
    ctx.font = '500 10px Montserrat, sans-serif'
    const paddingX = 6
    const paddingY = 4
    const minHeight = 16

    const darkenHex = (hex: string, factor = 0.35) => {
      const match = /^#?([a-fA-F0-9]{6})$/.exec(hex)
      if (!match) return 'rgba(0,0,0,0.7)'
      const num = parseInt(match[1], 16)
      const r = Math.floor(((num >> 16) & 0xff) * factor)
      const g = Math.floor(((num >> 8) & 0xff) * factor)
      const b = Math.floor((num & 0xff) * factor)
      const toHex = (v: number) => v.toString(16).padStart(2, '0')
      return `#${toHex(r)}${toHex(g)}${toHex(b)}`
    }

    const fitLabel = (text: string, maxWidth: number) => {
      if (ctx.measureText(text).width <= maxWidth) return text
      const ellipsis = '...'
      if (ctx.measureText(ellipsis).width > maxWidth) return ''
      let trimmed = text
      while (trimmed.length > 0 && ctx.measureText(trimmed + ellipsis).width > maxWidth) {
        trimmed = trimmed.slice(0, -1)
      }
      return trimmed ? trimmed + ellipsis : ''
    }

    metas.forEach((meta: any, datasetIndex: number) => {
      const ds = datasets[datasetIndex]
      const label = ds?.label || ''
      if (!label) return

      meta.data?.forEach((el: any, barIndex: number) => {
        const props = el.getProps ? el.getProps(['x', 'y', 'base', 'width', 'height'], true) : el
        const xCenter = props?.x ?? el.x ?? 0
        const top = Math.min(props?.y ?? el.y ?? 0, props?.base ?? el.base ?? 0)
        const height = Math.abs((props?.base ?? el.base ?? 0) - (props?.y ?? el.y ?? 0))
        const width = props?.width ?? el.width ?? 0

        // Skip if the segment is too small to fit the label
        if (!width || height < minHeight) return

        const maxTextWidth = width - paddingX * 2
        const displayLabel = fitLabel(label, maxTextWidth)
        if (!displayLabel) return

        const drawX = xCenter - width / 2 + paddingX
        const drawY = top + paddingY

        const colorSource = Array.isArray(ds?.backgroundColor) ? ds.backgroundColor[barIndex] : ds?.backgroundColor
        const textColor = typeof colorSource === 'string' ? darkenHex(colorSource) : 'rgba(0,0,0,0.7)'

        ctx.save()
        ctx.fillStyle = textColor
        ctx.shadowColor = 'rgba(0,0,0,0.18)'
        ctx.shadowBlur = 4
        ctx.fillText(displayLabel, drawX, drawY)
        ctx.restore()
      })
    })
    ctx.restore()
  }
}

// External tooltip renderer for overview spending trends chart (no border, with shadow)
let overviewSpendingTrendsTooltipEl: HTMLDivElement | null = null
let overviewSpendingTrendsMouseMoveHandler: ((e: MouseEvent) => void) | null = null
let overviewSpendingTrendsMobileCleanup: (() => void) | null = null

const renderOverviewSpendingTrendsTooltip = (context: any) => {
  const { chart, tooltip } = context
  
  // Create tooltip element on first call
  if (!overviewSpendingTrendsTooltipEl) {
    overviewSpendingTrendsTooltipEl = document.createElement('div')
    overviewSpendingTrendsTooltipEl.style.position = 'fixed'
    overviewSpendingTrendsTooltipEl.style.pointerEvents = 'none'
    overviewSpendingTrendsTooltipEl.style.zIndex = '9999'
    overviewSpendingTrendsTooltipEl.style.transition = 'opacity 0.1s ease'
    document.body.appendChild(overviewSpendingTrendsTooltipEl)
  }
  
  const el = overviewSpendingTrendsTooltipEl
  const canvas = chart.canvas as HTMLCanvasElement
  
  // Hide if no tooltip
  if (tooltip.opacity === 0) {
    el.style.opacity = '0'
    // Remove mousemove listener when tooltip hides
    if (overviewSpendingTrendsMouseMoveHandler) {
      canvas.removeEventListener('mousemove', overviewSpendingTrendsMouseMoveHandler)
      overviewSpendingTrendsMouseMoveHandler = null
    }
    // Cleanup mobile dismiss handlers when tooltip hides
    if (overviewSpendingTrendsMobileCleanup) {
      overviewSpendingTrendsMobileCleanup()
      overviewSpendingTrendsMobileCleanup = null
    }
    return
  }
  
  const isDark = document.documentElement.classList.contains('dark')
  const bg = isDark ? 'rgba(40, 40, 40, 0.95)' : 'rgba(255, 255, 255, 0.95)'
  const bodyColor = isDark ? '#f4f4f5' : '#111827'
  
  // Get the data point
  const dataPoint = tooltip.dataPoints?.[0]
  if (!dataPoint) {
    el.style.opacity = '0'
    return
  }
  
  const label = dataPoint.dataset?.label || ''
  const value = formatCurrency(dataPoint.parsed?.y ?? 0)
  const color = dataPoint.dataset?.backgroundColor || dataPoint.dataset?.borderColor || '#3b82f6'
  
  // Get the element position for positioning the tooltip beside it
  const element = dataPoint.element
  const segmentCenterY = element ? (element.y + (element.base ?? element.y)) / 2 : (tooltip.caretY || 0)
  const segmentX = element?.x ?? (tooltip.caretX || 0)
  
  // Determine if bar is on left or right side of chart to position tooltip accordingly
  const chartArea = chart.chartArea
  const chartCenterX = (chartArea.left + chartArea.right) / 2
  const showOnRight = segmentX < chartCenterX // If bar is on left, show tooltip on right
  
  el.style.background = bg
  el.style.border = 'none'
  el.style.borderRadius = '8px'
  el.style.boxShadow = isDark
    ? '0 10px 30px rgba(0,0,0,0.45)'
    : '0 10px 30px rgba(0,0,0,0.12)'
  el.style.padding = '10px 12px'
  el.style.minWidth = '100px'
  el.style.opacity = '1'
  el.style.fontFamily = 'Montserrat, sans-serif'
  el.style.fontSize = '13px'
  el.style.lineHeight = '1.45'
  el.style.color = bodyColor
  
  // Clear existing content
  el.innerHTML = ''

  // Create container div
  const containerDiv = document.createElement('div')
  containerDiv.style.display = 'flex'
  containerDiv.style.alignItems = 'center'
  containerDiv.style.gap = '8px'

  // Add color box
  const colorSpan = document.createElement('span')
  colorSpan.style.display = 'inline-block'
  colorSpan.style.width = '12px'
  colorSpan.style.height = '12px'
  colorSpan.style.background = color
  colorSpan.style.borderRadius = '2px'
  colorSpan.style.flexShrink = '0'
  containerDiv.appendChild(colorSpan)

  // Add text
  const textSpan = document.createElement('span')
  textSpan.style.fontWeight = '600'
  textSpan.textContent = `${label}: ${value}`
  containerDiv.appendChild(textSpan)

  el.appendChild(containerDiv)
  
  const rect = canvas.getBoundingClientRect()
  
  // Initial position
  const mouseY = chart._lastEvent?.y ?? segmentCenterY
  
  if (showOnRight) {
    // Position to the right of the segment
    const x = rect.left + segmentX + 16
    el.style.left = `${x}px`
    el.style.transform = 'translateY(-50%)'
  } else {
    // Position to the left of the segment
    const x = rect.left + segmentX - 16
    el.style.left = `${x}px`
    el.style.transform = 'translateX(-100%) translateY(-50%)'
  }
  
  el.style.top = `${rect.top + mouseY - 24}px`
  
  // Set up mousemove listener for real-time Y tracking
  if (!overviewSpendingTrendsMouseMoveHandler) {
    overviewSpendingTrendsMouseMoveHandler = (e: MouseEvent) => {
      if (overviewSpendingTrendsTooltipEl && overviewSpendingTrendsTooltipEl.style.opacity !== '0') {
        overviewSpendingTrendsTooltipEl.style.top = `${e.clientY - 24}px`
      }
    }
    canvas.addEventListener('mousemove', overviewSpendingTrendsMouseMoveHandler)
  }

  // Setup mobile tooltip dismiss behavior
  if (overviewSpendingTrendsMobileCleanup) {
    overviewSpendingTrendsMobileCleanup()
    overviewSpendingTrendsMobileCleanup = null
  }

  const dismissTooltip = () => {
    if (chart && chart.tooltip) {
      const tooltip = chart.tooltip as any
      tooltip.setActiveElements([], { x: 0, y: 0 })
      chart.update('none')
    }
  }

  overviewSpendingTrendsMobileCleanup = setupMobileTooltipDismiss(
    el,
    canvas,
    dismissTooltip
  )
}

const overviewSpendingTrendsOptions = computed(() => {
  const isDark = isDarkMode.value
  return {
    responsive: true,
    maintainAspectRatio: false,
    animation: false as const,
    plugins: {
      legend: { display: false },
      tooltip: {
        enabled: false,
        external: renderOverviewSpendingTrendsTooltip,
        backgroundColor: isDark ? 'rgba(40, 40, 40, 0.95)' : 'rgba(255, 255, 255, 0.95)',
        titleColor: isDark ? '#a1a1aa' : '#6b7280',
        bodyColor: isDark ? '#f4f4f5' : '#111827',
        padding: 12,
        cornerRadius: 8,
        displayColors: true,
        boxWidth: 12,
        boxHeight: 12,
        boxPadding: 6,
        animation: false as const,
        multiKeyBackground: 'transparent',
        titleFont: { family: 'Montserrat', size: 11, weight: 500 },
        bodyFont: { family: 'Montserrat', size: 13, weight: 600 },
        mode: 'nearest' as const,
        intersect: true,
        position: 'centerSegment' as any
      }
    },
    scales: {
      x: {
        stacked: true,
        display: true,
        grid: { display: false },
        border: {
          display: true,
          width: 1
        },
        ticks: {
          color: isDark ? '#9ca3af' : '#6b7280',
          font: {
            family: 'Montserrat',
            size: 10
          },
          padding: 12
        }
      },
      y: {
        stacked: true,
        display: false,
        grid: { display: false },
        border: { display: false },
        ticks: { display: false }
      }
    },
    barPercentage: 0.75,
    categoryPercentage: 0.75,
    layout: { padding: { top: 18 } }
  }
})

// Budget metrics
const budgetSpentPct = ref(0)
const budgetBalancePct = ref(0)
const budgetHoverRing = ref<'inner' | 'outer' | null>(null)

const budgetSpentColor = computed(() => {
  if (budgetSpentPct.value >= 1) return '#ef4444' // red
  if (budgetSpentPct.value >= 0.9) return '#f59e0b' // amber
  return '#22c55e' // green
})
const budgetBalanceColor = computed(() => {
  if (budgetBalancePct.value >= 0.5) return '#22c55e' // green
  if (budgetBalancePct.value >= 0.25) return '#f59e0b' // amber
  return '#ef4444' // red
})

const budgetOuterRingStyle = computed(() => ({
  filter: budgetHoverRing.value === 'outer' ? `drop-shadow(0 0 8px ${budgetBalanceColor.value}66)` : 'none',
  transition: 'filter 120ms ease-out'
}))

const budgetInnerRingStyle = computed(() => ({
  filter: budgetHoverRing.value === 'inner' ? `drop-shadow(0 0 8px ${budgetSpentColor.value}66)` : 'none',
  transition: 'filter 120ms ease-out'
}))

// Budget center display based on hover - numeric value for AnimatedNumber
const budgetCenterValueNumeric = computed(() => {
  if (budgetHoverRing.value === 'outer') {
    return Math.round(budgetBalancePct.value * 100)
  }
  // Default: show spent percentage (inner ring) - use Math.floor to match Budget.vue
  return Math.floor(budgetSpentPct.value * 100)
})

// Formatter for budget percentage
const formatBudgetPercent = (n: number) => `${Math.round(n)}%`

const budgetCenterLabel = computed(() => {
  if (budgetHoverRing.value === 'outer') {
    return 'of liquid funds budgeted'
  }
  return 'budget spent'
})

const budgetCenterLabelClass = computed(() => {
  if (budgetHoverRing.value === 'outer') {
    return 'text-[9px] leading-[12px]'
  }
  return 'text-[11px] leading-tight'
})

// Detect which ring is being hovered
const handleBudgetMouseMove = (event: MouseEvent) => {
  const target = event.currentTarget as HTMLElement
  if (!target) return
  
  const rect = target.getBoundingClientRect()
  const x = event.clientX - rect.left
  const y = event.clientY - rect.top
  
  // Chart is centered in the container
  const chartCenterX = rect.width / 2
  const chartCenterY = rect.height / 2
  
  // Calculate distance from center
  const dx = x - chartCenterX
  const dy = y - chartCenterY
  const distance = Math.sqrt(dx * dx + dy * dy)
  
  // Compute dynamic thresholds based on SVG viewBox and container size
  const VIEWBOX_SIZE = 224
  const INNER_R = 68
  const OUTER_R = 100
  const STROKE = 18
  const scale = Math.min(rect.width, rect.height) / VIEWBOX_SIZE
  const innerMin = (INNER_R - STROKE / 2) * scale
  const innerMax = (INNER_R + STROKE / 2) * scale
  const outerMin = (OUTER_R - STROKE / 2) * scale
  const outerMax = (OUTER_R + STROKE / 2) * scale
  
  if (distance >= innerMin && distance <= innerMax) {
    budgetHoverRing.value = 'inner'
  } else if (distance >= outerMin && distance <= outerMax) {
    budgetHoverRing.value = 'outer'
  } else {
    budgetHoverRing.value = null
  }
}

// Chart refs
const miniNetWorthChartRef = ref<HTMLCanvasElement | null>(null)
let miniNetWorthChartInstance: ChartJS | null = null
let miniNwRetryTimer: number | null = null
let miniNwRetryCount = 0
// If the ref attaches after our initial attempt, try rendering again
watch(() => miniNetWorthChartRef.value, (el) => {
  if (el) {
    // Defer to ensure it's attached
    requestAnimationFrame(() => {
      const connected = (miniNetWorthChartRef.value && (miniNetWorthChartRef.value as HTMLCanvasElement).isConnected) || false
      if (connected) {
        miniNwRetryCount = 0
        if (miniNwRetryTimer !== null) {
          window.clearTimeout(miniNwRetryTimer)
          miniNwRetryTimer = null
        }
        void updateMiniNetWorthChart()
      }
    })
  }
})

// Overview real-time chart state
const overviewRtRange = ref<RealtimeRange>('1M')
// Use shallowRef for chart data arrays - we always replace entirely, no deep reactivity needed
const overviewRtLabels = shallowRef<string[]>([])
const overviewRtValues = shallowRef<(number | null)[]>([])
const overviewRtHoverIndex = ref<number | null>(null)
// @ts-expect-error unused
const { buildSeries: buildOverviewRtSeries, buildMonthlyOverviewSeries } = useNetWorthRealtime()

const handleOverviewRtRangeChange = (v: string) => {
  const internalRange = mapDisplayToInternal(v)
  overviewRtRange.value = internalRange
}

// Net worth change metrics (since start of month)
const overviewNwFirstValue = computed(() => {
  // Find first non-null value in the month
  for (const v of overviewRtValues.value) {
    if (v !== null && typeof v === 'number' && isFinite(v)) {
      return v
    }
  }
  return 0
})

// Current or hovered value
const overviewNwDisplayValue = computed(() => {
  const idx = overviewRtHoverIndex.value
  if (idx !== null && idx >= 0 && idx < overviewRtValues.value.length) {
    const hoveredValue = overviewRtValues.value[idx]
    if (hoveredValue !== null && typeof hoveredValue === 'number' && isFinite(hoveredValue)) {
      return hoveredValue
    }
  }

  // When not hovering, use the last value from the chart data for consistency
  // Fall back to liveNetWorth if chart has no data yet
  for (let i = overviewRtValues.value.length - 1; i >= 0; i--) {
    const v = overviewRtValues.value[i]
    if (v !== null && typeof v === 'number' && isFinite(v)) {
      return v
    }
  }

  return Number(liveNetWorth.value || 0)
})

const overviewNwChangeAbs = computed(() => {
  // Always use chart data for consistency
  // Shows change from first data point to current/hovered point
  const first = overviewNwFirstValue.value
  const current = overviewNwDisplayValue.value
  if (!first) return 0

  // On day 1 (only 1 data point), use the full net worth change
  // This includes income, outflows, AND investment gains - the complete picture
  const nonNullCount = overviewRtValues.value.filter(v => v !== null && typeof v === 'number').length
  if (nonNullCount <= 1) {
    return overviewNetIncome.value
  }

  return current - first
})

const overviewNwChangePct = computed(() => {
  // Always use chart data for consistency
  // Shows percentage change from first data point to current/hovered point
  const first = overviewNwFirstValue.value
  if (!first || first === 0) return 0
  const current = overviewNwDisplayValue.value

  // On day 1 (only 1 data point), calculate % from full net worth change
  // Baseline = current net worth - net income (income + investment gains - outflows)
  const nonNullCount = overviewRtValues.value.filter(v => v !== null && typeof v === 'number').length
  if (nonNullCount <= 1) {
    const netIncome = overviewNetIncome.value
    const baseline = current - netIncome
    if (baseline === 0) return 0
    return netIncome / baseline
  }

  return (current - first) / first
})

// Keep the current day's value aligned with live net worth immediately after price refreshes
watch(liveNetWorth, (v) => {
  try {
    if (!isCurrentMonth.value) return
    if (overviewRtValues.value.length === 0) return
    const today = new Date()
    // Ensure the Overview month matches today's month
    if (
      today.getFullYear() !== overviewMonth.value.getFullYear() ||
      today.getMonth() !== overviewMonth.value.getMonth()
    ) return

    // Find today's index by matching the date in labels (not the last element)
    // The array now contains all days of the month, so the last element is NOT today
    const todayYear = today.getFullYear()
    const todayMonth = today.getMonth()
    const todayDay = today.getDate()

    const todayIndex = overviewRtLabels.value.findIndex((label: string) => {
      if (!label) return false
      const labelDate = new Date(label)
      return labelDate.getFullYear() === todayYear &&
             labelDate.getMonth() === todayMonth &&
             labelDate.getDate() === todayDay
    })

    if (todayIndex >= 0) {
      const next = overviewRtValues.value.slice()
      next[todayIndex] = Number(v || 0)
      overviewRtValues.value = next
    }
  } catch {}
})

// Refresh overview when accounts are added or deleted
let accountsRefreshTimer: number | null = null
let lastAccountCount = ref(accounts.value.length)
const accountCountChanging = ref(false)
watch(() => accounts.value.length, (newCount) => {
  // Detect account count change
  if (newCount !== lastAccountCount.value) {
    lastAccountCount.value = newCount
    accountCountChanging.value = true

    // Immediately update the chart if on overview tab (for instant visual feedback)
    if (activeTab.value === 'overview') {
      void updateOverviewRealtimeChart()
    }

    // Debounce full refresh to avoid excessive operations
    if (accountsRefreshTimer) window.clearTimeout(accountsRefreshTimer)
    accountsRefreshTimer = window.setTimeout(async () => {
      try {
        // Do a full refresh if on overview tab, otherwise just mark as stale
        if (activeTab.value === 'overview') {
          await refreshOverview()
        } else {
          // Mark as stale so it refreshes when we switch back to overview
          overviewLastRefreshTime.value = 0
        }
      } catch (e) {
        console.error('[Overview] Failed to refresh after account change:', e)
      } finally {
        // Reset flag after a delay to allow liveAssets watch to skip the change
        setTimeout(() => {
          accountCountChanging.value = false
        }, 500)
      }
    }, 150)
  }
})

// Title override for hovered state
const overviewNwTitle = computed(() => {
  const idx = overviewRtHoverIndex.value
  if (idx !== null && idx >= 0 && idx < overviewRtLabels.value.length) {
    const iso = overviewRtLabels.value[idx]
    if (iso) {
      const d = new Date(iso)
      if (!isNaN(d.getTime())) {
        const dd = String(d.getDate()).padStart(2, '0')
        const mm = String(d.getMonth() + 1).padStart(2, '0')
        const yyyy = d.getFullYear()
        return `${dd}.${mm}.${yyyy}`
      }
    }
  }
  return undefined
})

const refreshOverview = async () => {
  // Guard against concurrent executions (prevents race conditions on initial load)
  if (overviewLoading.value) return

  overviewLoading.value = true
  
  try {
    // Get month bounds
    const year = overviewMonth.value.getFullYear()
    const month = overviewMonth.value.getMonth()
    const monthStart = new Date(Date.UTC(year, month, 1))
    const monthEnd = new Date(Date.UTC(year, month + 1, 0))

    // Calculate start-of-month cash balance (non-investment accounts)
    // Work backwards from current: currentCash - monthTransactionDeltas
    const currentCash = Number(liveNetWorth.value || 0) - Number(portfolioAum.value || 0)

    if (!auth.user) {
      throw new Error('User not authenticated')
    }

    // Check cache first (valid for 2 minutes)
    const monthKeyStr = `${year}-${String(month + 1).padStart(2, '0')}`
    const CACHE_KEY = `overview_month_txs_v2_${auth.user.id}_${monthKeyStr}` // v2 = includes decrypted fiat_amount
    const CACHE_DURATION = 2 * 60 * 1000 // 2 minutes
    let monthTxs: Array<{ date?: string; transaction_type: string; from_account_id?: string; to_account_id?: string; amount?: number; currency_code?: string; fiat_amount?: number; payee?: string; amount_encrypted?: string; payee_encrypted?: string }> = []
    
    try {
      const cached = localStorage.getItem(CACHE_KEY)
      if (cached) {
        const { data, timestamp } = JSON.parse(cached)
        if (Date.now() - timestamp < CACHE_DURATION) {
          monthTxs = data
        }
      }
    } catch {}

    // Fetch if not cached
    if (monthTxs.length === 0) {
      // Optimization: Fetch month transactions once and reuse for both calculations
      // (Previously fetched twice: once by created_at, once by date)
      monthTxs = await supabaseRequest<Array<{ date?: string; transaction_type: string; from_account_id?: string; to_account_id?: string; amount?: number; currency_code?: string; fiat_amount?: number; payee?: string; amount_encrypted?: string; payee_encrypted?: string }>>(
        client => client
          .from('transactions')
          .select('id, date, transaction_type, from_account_id, to_account_id, currency_code, amount_encrypted, fiat_amount_encrypted, payee_encrypted')
          .eq('user_id', auth.user!.id)  // EXPLICIT user filter
          .gte('date', monthStart.toISOString().split('T')[0])
          .lte('date', monthEnd.toISOString().split('T')[0]),
        { context: 'statistics.monthTransactions', retries: 1 }
      ) || []

      // Decrypt results
      if (monthTxs.length > 0) {
        try {
          const fieldsToDecrypt: EncryptableField[] = ['amount', 'fiat_amount', 'payee']
          monthTxs = await encryption.decryptBatch(
            monthTxs as unknown as Record<string, unknown>[],
            fieldsToDecrypt,
            auth.user!.id
          ) as unknown as typeof monthTxs
        } catch (e) {
          console.error('[Statistics] Failed to decrypt month transactions:', e)
        }
      }

      // Cache for 2 minutes in localStorage (survives page refresh)
      try {
        localStorage.setItem(CACHE_KEY, JSON.stringify({
          data: monthTxs,
          timestamp: Date.now()
        }))
      } catch {}
    }

    // Calculate cash delta during month (same logic as buildNonInvestmentBaselinePerBucket)
    const primaryCurr = String(userPrimaryCurrency.value || 'USD').toUpperCase()
    const invSet = new Set(['stocks', 'crypto', 'commodities', 'forex'])
    const nonInvAccountIds = new Set<string>()
    const invAccountIds = new Set<string>()
    for (const a of accounts.value) {
      const t = accountTypes.value.find(tt => tt.id === a.account_type_id)
      const cat = t?.category || a.account_type?.category
      if (!cat || !invSet.has(cat)) nonInvAccountIds.add(a.id)
      else invAccountIds.add(a.id)
    }

    let monthCashDelta = 0
    for (const tx of monthTxs) {
      if (String(tx.payee || '').toLowerCase() === 'starting balance') continue
      
      const fromId = tx.from_account_id
      const toId = tx.to_account_id
      const fromNonInv = !!(fromId && nonInvAccountIds.has(fromId))
      const toNonInv = !!(toId && nonInvAccountIds.has(toId))
      const fromInv = !!(fromId && invAccountIds.has(fromId))
      const toInv = !!(toId && invAccountIds.has(toId))
      
      const amtFiat = (typeof tx.fiat_amount === 'number' && tx.fiat_amount > 0)
        ? Number(tx.fiat_amount)
        : ((tx.currency_code && tx.currency_code.toUpperCase() === primaryCurr && typeof tx.amount === 'number') ? Number(tx.amount) : 0)
      
      if (!(amtFiat > 0)) continue
      
      let delta = 0
      switch (tx.transaction_type) {
        case 'inflow':
          if (fromNonInv) delta += amtFiat
          break
        case 'outflow':
          if (fromNonInv) delta -= amtFiat
          break
        case 'transfer':
          if (fromNonInv && toInv) delta -= amtFiat
          else if (fromInv && toNonInv) delta += amtFiat
          break
        case 'investment':
          if (fromNonInv && toInv) delta -= amtFiat
          else if (fromInv && toNonInv) delta += amtFiat
          break
      }
      monthCashDelta += delta
    }
    
    overviewStartOfMonthCash.value = currentCash - monthCashDelta

    // Calculate income/outflows from the same transaction set (reuse monthTxs)
    // Optimization: No need to fetch again, we already have the data!
    let income = 0
    let outflows = 0
    for (const t of monthTxs) {
      if (String(t.payee || '').toLowerCase() === 'starting balance') continue
      // Include all inflows for monthly overview (needed for net worth change calculation)
      if (t.transaction_type === 'inflow') {
        income += Number(t.fiat_amount || t.amount || 0)
      } else if (t.transaction_type === 'outflow') {
        outflows += Number(t.amount || 0)
      }
    }
    overviewIncome.value = income
    overviewOutflows.value = outflows

    // Get investment gains from portfolio monthly P/L without blocking UI
    const monthKey = monthStart.toISOString()

    // 1. Try sessionStorage cache first for instant display
    const plCache = readPLCache()
    const hasCachedPL = plCache && plCache.monthKey === monthKey

    if (hasCachedPL) {
      // Show cached values immediately (no spinner)
      overviewInvestmentGains.value = plCache.investmentGains
      overviewInvestmentReturnPct.value = plCache.investmentReturnPct
      overviewInvestmentsByClass.value = plCache.investmentsByClass
      isInvestmentPLLoading.value = false
    } else {
      // No cache - show loading state, keep values at 0
      isInvestmentPLLoading.value = true
      overviewInvestmentGains.value = 0
      overviewInvestmentReturnPct.value = 0
      overviewInvestmentsByClass.value = []
    }

    // Run portfolio refresh, assets/debts fetch, and budget calculations in parallel
    // These are independent operations that don't depend on each other
    const monthDataCached = monthlyPerformance.value.find(m => m.monthKey === monthKey)
    const needsPortfolioRefresh = !isPortfolioFresh()
    const targetMonth = new Date(year, month, 1)

    await Promise.all([
      // 1. Portfolio refresh and investment updates
      (async () => {
        if (needsPortfolioRefresh) {
          await refreshPortfolio()
          const monthDataLatest = monthlyPerformance.value.find(m => m.monthKey === monthKey)
          if (monthDataLatest) {
            const oldGains = overviewInvestmentGains.value
            const newGains = monthDataLatest.pnl
            const gainsChanged = Math.abs(newGains - oldGains) > 0.01

            overviewInvestmentGains.value = newGains

            if (gainsChanged) {
              adjustChartBaseline()
            }

            await updateOverviewInvestments()
            isInvestmentPLLoading.value = false

            writePLCache({
              monthKey,
              investmentGains: overviewInvestmentGains.value,
              investmentReturnPct: overviewInvestmentReturnPct.value,
              investmentsByClass: overviewInvestmentsByClass.value
            })
          }
        } else if (monthDataCached && monthDataCached.pnl !== undefined) {
          overviewInvestmentGains.value = monthDataCached.pnl
          await updateOverviewInvestments()
          isInvestmentPLLoading.value = false

          writePLCache({
            monthKey,
            investmentGains: overviewInvestmentGains.value,
            investmentReturnPct: overviewInvestmentReturnPct.value,
            investmentsByClass: overviewInvestmentsByClass.value
          })
        } else {
          await updateOverviewInvestments()
        }
      })(),

      // 2. Assets and debts for selected month
      (async () => {
        if (isCurrentMonth.value) {
          overviewAssets.value = Number(liveAssets.value || 0)
          overviewDebts.value = Number(liveDebts.value || 0)
        } else {
          try {
            if (!auth.user) {
              overviewAssets.value = 0
              overviewDebts.value = 0
              return
            }
            const monthKeyIso = monthStart.toISOString().split('T')[0]

            let hist = await supabaseRequest<{ assets?: number; debts?: number; assets_encrypted?: string; debts_encrypted?: string } | null>(
              client => client
                .from('net_worth_history')
                .select('assets_encrypted, debts_encrypted')
                .eq('user_id', auth.user!.id)
                .eq('month', monthKeyIso)
                .single(),
              { context: 'statistics.netWorthHistory', retries: 1 }
            ).catch(() => null)

            if (hist) {
              try {
                const fieldsToDecrypt: EncryptableField[] = ['assets', 'debts']
                const decrypted = await encryption.decryptRecord(hist as unknown as Record<string, unknown>, fieldsToDecrypt, auth.user!.id)
                hist = decrypted as typeof hist
              } catch {}
            }

            if (hist) {
              overviewAssets.value = Number(hist.assets || 0)
              overviewDebts.value = Number(hist.debts || 0)
            } else {
              overviewAssets.value = 0
              overviewDebts.value = 0
            }
          } catch {
            overviewAssets.value = 0
            overviewDebts.value = 0
          }
        }
      })(),

      // 3. Budget metrics
      (async () => {
        budgetStore.setMonth(targetMonth)
        await budgetStore.fetchLedger()

        const firstOfMonth = (d: Date) => new Date(d.getFullYear(), d.getMonth(), 1)
        const isVisibleForSelectedMonth = (c: any) => {
          if (!c.archived_at) return true
          const archiveMonth = firstOfMonth(new Date(c.archived_at))
          return targetMonth <= archiveMonth
        }

        const subCategories = budgetStore.categories.filter(c => !!c.parent_id && isVisibleForSelectedMonth(c))

        let totalBudgeted = 0
        let totalSpent = 0
        let totalPrior = 0
        let committedBalances = 0

        for (const sub of subCategories) {
          const budgeted = budgetStore.budgetForCategory(sub.id)
          const prior = budgetStore.priorForCategory(sub.id)
          const spent = budgetStore.spentForCategory(sub.id)

          totalBudgeted += budgeted
          totalSpent += spent
          totalPrior += prior

          const effectiveBalance = budgeted + prior - spent
          if (effectiveBalance > 0) {
            committedBalances += effectiveBalance
          }
        }

        const budgetCap = Math.max(0, Number((totalBudgeted + totalPrior).toFixed(2)))
        if (budgetCap <= 0) {
          budgetSpentPct.value = totalSpent > 0 ? 1 : 0
        } else {
          const pct = (totalSpent / budgetCap) * 100
          budgetSpentPct.value = Math.max(0, Math.min(100, Math.floor(pct))) / 100
        }

        const liquidFunds = isCurrentMonth.value
          ? Number(useAccounts().onBudgetTotal.value || 0)
          : Number(overviewStartOfMonthCash.value || 0)
        budgetBalancePct.value = liquidFunds > 0 ? Math.max(0, Math.min(committedBalances / liquidFunds, 1)) : 0
      })()
    ])
    
    // Update charts (income/outflows are now loaded, so baseline won't jump)
    await Promise.all([
      updateMiniNetWorthChart(),
      updateOverviewRealtimeChart(),
      updateOverviewInvestments(),
      updateOverviewSpendingTrends(monthStart, year, month),
      updateOverviewDailySpending(monthStart, monthEnd)
    ])

    // Baseline is now pre-calculated in updateOverviewRealtimeChart before setting values
    // No post-adjustment needed - chart renders with correct baseline from the start!

    // Update refresh timestamp for staleness check
    overviewLastRefreshTime.value = Date.now()
  } catch (error) {
    console.error('Error refreshing overview:', error)
  } finally {
    overviewLoading.value = false
  }
}

// Update investments module with gains/losses by asset class
// Uses monthlyPerformance.byClass as single source of truth for consistent data
const updateOverviewInvestments = async () => {
  try {
    // Skip populating chart if we're still loading P/L data (avoid showing wrong values)
    if (isInvestmentPLLoading.value) {
      overviewInvestmentsChartData.value = { labels: [], datasets: [] }
      return
    }

    // Calculate monthly return percentage based on AUM and monthly P/L
    const currentAum = Number(portfolioAum.value || 0)
    const monthlyPnl = overviewInvestmentGains.value

    // Estimate return % based on current AUM (simplified)
    if (currentAum > 0) {
      overviewInvestmentReturnPct.value = monthlyPnl / currentAum
    } else {
      overviewInvestmentReturnPct.value = 0
    }

    // Get gains/losses by asset class
    const items: Array<{ label: string; value: number }> = []

    // Map asset class keys to display labels
    const labelMap: Record<string, string> = {
      stocks: 'Stocks/ETFs',
      crypto: 'Crypto',
      commodities: 'Commodities',
      forex: 'Forex',
      real_estate: 'Real Estate'
    }

    // Always use monthlyPerformance.byClass as single source of truth
    // This ensures consistency between P/L number and chart, avoiding race conditions
    // where monthlyPnlByClass could show stale values before metricsState is populated
    const normalizedMonth = new Date(Date.UTC(
      overviewMonth.value.getFullYear(),
      overviewMonth.value.getMonth(),
      1
    ))
    const monthKey = normalizedMonth.toISOString()
    const monthData = monthlyPerformance.value.find(m => m.monthKey === monthKey)

    if (monthData && monthData.byClass) {
      for (const [assetClass, pnl] of Object.entries(monthData.byClass)) {
        // For current month: also show categories with 0 P/L if they have holdings
        const hasHoldings = isCurrentMonth.value &&
          portfolioSidebarGroups.value.some(g => g.category === assetClass)
        if (pnl !== undefined && (pnl !== 0 || hasHoldings)) {
          items.push({ label: labelMap[assetClass] || assetClass, value: pnl })
        }
      }
    }

    // Sort by absolute value desc for stable order
    items.sort((a, b) => Math.abs(b.value) - Math.abs(a.value))
    overviewInvestmentsByClass.value = items

    // Build chart data: bars centered on zero with positive/negative values
    const labels = items.map(i => i.label)
    const data = items.map(i => i.value)
    // Hover colors: lighter in dark mode, slightly darker in light mode
    const isDark = isDarkMode.value
    const greenHover = isDark ? '#5DD9CC' : '#26B8A8'
    const redHover = isDark ? '#FD8A91' : '#F04D56'
    
    overviewInvestmentsChartData.value = {
      labels,
      datasets: [{
        type: 'bar' as const,
        label: 'Returns',
        backgroundColor: data.map(v => v >= 0 ? '#2BCBBA' : '#FC5C65'),
        hoverBackgroundColor: data.map(v => v >= 0 ? greenHover : redHover),
        borderRadius: 6,
        minBarLength: 2, // Ensure even very small values show a minimal bar
        barPercentage: 0.96,
        categoryPercentage: 0.96,
        data
      }]
    }
  } catch (error) {
    console.error('Error updating overview investments:', error)
    overviewInvestmentsByClass.value = []
    overviewInvestmentsChartData.value = { labels: [], datasets: [] }
  }
}

// Watch for asset value changes and update overview modules (triggered by manual price refresh)
// Use liveAssets as trigger since it's reactive to price changes (portfolioAum has its own cache)
let lastOverviewRefreshTime = ref(0)
let lastAumForDelta = ref(0)
watch(liveAssets, async (newAssets, oldAssets) => {
  // Only update if viewing current month (update in background even if not on overview tab)
  if (!isCurrentMonth.value) return

  // Skip if accounts are being added/deleted (not a price change)
  if (accountCountChanging.value) {
    // Reset lastAumForDelta to current value to avoid incorrect delta on next price change
    lastAumForDelta.value = Number(portfolioAum.value || 0)
    return
  }

  // Debounce: wait at least 2 seconds between updates
  const now = Date.now()
  if (now - lastOverviewRefreshTime.value < 2000) return

  // Only trigger if assets changed meaningfully (indicates price refresh)
  if (!oldAssets || Math.abs(newAssets - oldAssets) < 0.01) return

  lastOverviewRefreshTime.value = now

  // INSTANT UPDATE: Derive P/L change from AUM delta (no async operations!)
  // Since only prices changed (no new transactions), delta P/L = delta AUM
  // But only if we're not in loading state (initial P/L must be correct first)
  const currentAum = Number(portfolioAum.value || 0)
  if (lastAumForDelta.value > 0 && !isInvestmentPLLoading.value) {
    const aumDelta = currentAum - lastAumForDelta.value
    // Apply the delta to current month's P/L for instant sync
    overviewInvestmentGains.value += aumDelta

    // Re-adjust chart baseline immediately
    adjustChartBaseline()
  }
  lastAumForDelta.value = currentAum

  // Update assets/debts immediately (already updated but keep for consistency)
  overviewAssets.value = Number(liveAssets.value || 0)
  overviewDebts.value = Number(liveDebts.value || 0)

  // Background: Recompute precise values for investment returns module
  // This runs in the background and updates the chart when complete
  void (async () => {
    await refreshCurrentMonthQuick()
    await updateOverviewInvestments()
    void updateMiniNetWorthChart()
  })()
}, { flush: 'post' })


// Update daily spending module
const updateOverviewDailySpending = async (monthStart: Date, monthEnd: Date) => {
  try {
    if (!auth.user) {
      overviewDailySpendingData.value = { labels: [], datasets: [] }
      overviewDailySpendingAvg.value = 0
      return
    }

    // Fetch daily spending for the month
    let transactions = await supabaseRequest<Array<{ date: string; amount?: number; transaction_type: string; payee?: string; amount_encrypted?: string; payee_encrypted?: string }>>(
      client => client
        .from('transactions')
        .select('id, date, transaction_type, amount_encrypted, payee_encrypted')
        .eq('user_id', auth.user!.id)  // EXPLICIT user filter
        .eq('transaction_type', 'outflow')
        .gte('date', monthStart.toISOString().split('T')[0])
        .lte('date', monthEnd.toISOString().split('T')[0]),
      { context: 'statistics.dailySpending', retries: 1 }
    ) || []

    // Decrypt results
    if (transactions.length > 0) {
      try {
        const fieldsToDecrypt: EncryptableField[] = ['amount', 'payee']
        transactions = await encryption.decryptBatch(
          transactions as unknown as Record<string, unknown>[],
          fieldsToDecrypt,
          auth.user!.id
        ) as unknown as typeof transactions
      } catch (e) {
        console.error('[Statistics] Failed to decrypt daily spending transactions:', e)
      }
    }

    // Group by day (exclude starting balances)
    const spendingByDay = new Map<string, number>()
    for (const t of transactions) {
      // Skip starting balance transactions
      if (String(t.payee || '').toLowerCase() === 'starting balance') continue
      
      const dayKey = t.date
      const amount = Number(t.amount || 0)
      spendingByDay.set(dayKey, (spendingByDay.get(dayKey) || 0) + amount)
    }
    
    // Build chart data (all days in month)
    const year = monthStart.getUTCFullYear()
    const month = monthStart.getUTCMonth()
    const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getDate()
    const labels: string[] = []
    const data: number[] = []
    
    for (let day = 1; day <= daysInMonth; day++) {
      const dayDate = new Date(Date.UTC(year, month, day))
      const dayKey = dayDate.toISOString().split('T')[0]
      labels.push(String(day))
      data.push(spendingByDay.get(dayKey) || 0)
    }
    
    overviewDailySpendingData.value = {
      labels,
      datasets: [{
        backgroundColor: '#45AAF2',
        borderRadius: 6,
        data
      }]
    }
    
    // Calculate average (including days with zero spending, but excluding future days and days before first transaction)
    const today = new Date()
    const todayUTC = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()))

    // Find first transaction day in this month (don't count days before first transaction)
    let firstTransactionDay = 1
    if (transactions.length > 0) {
      const filteredTxs = transactions.filter((t: any) =>
        String(t.payee || '').toLowerCase() !== 'starting balance'
      )
      if (filteredTxs.length > 0) {
        const earliestTx = filteredTxs.reduce((earliest: any, tx: any) => {
          const txDate = new Date(tx.date)
          const earlyDate = new Date(earliest.date)
          return txDate < earlyDate ? tx : earliest
        })
        firstTransactionDay = new Date(earliestTx.date).getUTCDate()
      }
    }

    // Determine how many days to include
    let startDay = firstTransactionDay
    let endDay = daysInMonth
    if (year === todayUTC.getUTCFullYear() && month === todayUTC.getUTCMonth()) {
      // Current month - only include from first transaction to today
      endDay = todayUTC.getUTCDate()
    } else if (year > todayUTC.getUTCFullYear() || (year === todayUTC.getUTCFullYear() && month > todayUTC.getUTCMonth())) {
      // Future month - don't calculate average
      endDay = 0
    }

    // Calculate average only counting days from first transaction onward
    if (endDay >= startDay && endDay > 0) {
      const daysToCount = endDay - startDay + 1
      const relevantDays = data.slice(startDay - 1, endDay)
      const totalSpending = relevantDays.reduce((sum, v) => sum + v, 0)
      overviewDailySpendingAvg.value = totalSpending / daysToCount
    } else {
      overviewDailySpendingAvg.value = 0
    }
  } catch (error) {
    console.error('Error updating daily spending:', error)
    overviewDailySpendingData.value = { labels: [], datasets: [] }
    overviewDailySpendingAvg.value = 0
  }
}

// Update spending trends module
const updateOverviewSpendingTrends = async (_monthStart: Date, year: number, month: number) => {
  try {
    // Initialize spending data if needed
    await initializeSpending()

    // Ensure user is authenticated
    if (!auth.user) {
      // Clear overview spending data if no user
      overviewSpendingTrendsData.value = { labels: [], datasets: [] }
      overviewSpendingTotal.value = 0
      overviewSpendingPrevTotal.value = 0
      return
    }

    // CRITICAL: Get current user ID and explicitly filter
    const userId = auth.user.id

    // Get data for current month and previous month
    const currentMonthDate = new Date(Date.UTC(year, month, 1))
    const prevMonthDate = new Date(Date.UTC(year, month - 1, 1))

    // Check cache first (valid for 3 minutes)
    const CACHE_KEY = `overview_spending_${userId}_${year}_${month}`
    const CACHE_DURATION = 3 * 60 * 1000 // 3 minutes
    try {
      const cached = sessionStorage.getItem(CACHE_KEY)
      if (cached) {
        const { data, timestamp } = JSON.parse(cached)
        if (Date.now() - timestamp < CACHE_DURATION) {
          overviewSpendingTrendsData.value = data.chartData
          overviewSpendingTotal.value = data.currentTotal
          overviewSpendingPrevTotal.value = data.prevTotal
          overviewPrevMonthLabel.value = data.prevMonthLabel
          return
        }
      }
    } catch {}

    // Fetch transactions directly (not from view) to support encrypted-only mode
    const currentMonthEnd = new Date(Date.UTC(year, month + 1, 0)).toISOString().split('T')[0]
    const prevMonthStart = prevMonthDate.toISOString().split('T')[0]

    let txData = await supabaseRequest<Array<{ date: string; amount?: number; budget_category_id: string; from_account_id: string; transaction_type: string; amount_encrypted?: string }>>(
      client => client
        .from('transactions')
        .select('id, date, budget_category_id, from_account_id, transaction_type, amount_encrypted')
        .eq('user_id', userId)  // EXPLICIT user filter
        .eq('transaction_type', 'outflow')
        .gte('date', prevMonthStart)
        .lte('date', currentMonthEnd),
      { context: 'statistics.spendingByCategory', retries: 1 }
    ) || []

    // Decrypt results
    if (txData.length > 0) {
      try {
        const fieldsToDecrypt: EncryptableField[] = ['amount']
        txData = await encryption.decryptBatch(
          txData as unknown as Record<string, unknown>[],
          fieldsToDecrypt,
          userId
        ) as unknown as typeof txData
      } catch (e) {
        console.error('[Statistics] Failed to decrypt overview spending trends transactions:', e)
      }
    }

    // Filter to on-budget accounts only
    const onBudgetIds = new Set(accountsByCategory.value?.on_budget?.map(a => a.id) || [])

    // Aggregate by month and category client-side
    const rows: Array<{ month: string; category_id: string; spent_amount: number }> = []
    const aggregated = new Map<string, Map<string, number>>() // month -> category_id -> amount

    for (const tx of txData) {
      // Skip if not from on-budget account
      if (onBudgetIds.size > 0 && !onBudgetIds.has(tx.from_account_id)) continue
      if (!tx.budget_category_id) continue

      // Parse date and create UTC month key to match comparison keys
      const txDate = new Date(tx.date + 'T00:00:00Z')
      const monthKey = new Date(Date.UTC(txDate.getUTCFullYear(), txDate.getUTCMonth(), 1)).toISOString().split('T')[0]
      const amount = Number(tx.amount || 0)

      if (!aggregated.has(monthKey)) {
        aggregated.set(monthKey, new Map())
      }
      const categoryMap = aggregated.get(monthKey)!
      categoryMap.set(tx.budget_category_id, (categoryMap.get(tx.budget_category_id) || 0) + amount)
    }

    // Convert to rows format
    for (const [month, categoryMap] of aggregated) {
      for (const [category_id, spent_amount] of categoryMap) {
        rows.push({ month, category_id, spent_amount })
      }
    }

    // Build category totals for each month
    const currentMonthKey = currentMonthDate.toISOString().split('T')[0]
    const prevMonthKey = prevMonthDate.toISOString().split('T')[0]
    
    let currentTotal = 0
    let prevTotal = 0
    const categoriesMap = new Map<string, { current: number; prev: number; label: string }>()
    
    // Get categories for labeling
    const { fetchCategories, categories: budgetCategories } = useBudgetCategories()
    await fetchCategories()
    
    for (const row of rows) {
      const amount = Number(row.spent_amount || 0)
      const category = budgetCategories.value.find((c: any) => c.id === row.category_id)
      // Exclude Investments (either the sub-category itself or any category under master "Investments")
      const catName = String(category?.name || '').trim().toLowerCase()
      let parentName = ''
      if (category?.parent_id) {
        const parent = budgetCategories.value.find((c: any) => c.id === category.parent_id)
        parentName = String(parent?.name || '').trim().toLowerCase()
      }
      const isInvestment = catName === 'investments' || parentName === 'investments'
      if (isInvestment) continue
      const label = category?.name || 'Unknown'
      
      if (row.month === currentMonthKey) {
        currentTotal += amount
        const existing = categoriesMap.get(label) || { current: 0, prev: 0, label }
        existing.current += amount
        categoriesMap.set(label, existing)
      } else if (row.month === prevMonthKey) {
        prevTotal += amount
        const existing = categoriesMap.get(label) || { current: 0, prev: 0, label }
        existing.prev += amount
        categoriesMap.set(label, existing)
      }
    }
    
    overviewSpendingTotal.value = currentTotal
    overviewSpendingPrevTotal.value = prevTotal
    overviewPrevMonthLabel.value = prevMonthDate.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' })
    
    // Build stacked chart data
    const categoriesArray = Array.from(categoriesMap.values())
    categoriesArray.sort((a, b) => (b.current + b.prev) - (a.current + a.prev))
    
    // Use unified shared palette
    const COLORS = sharedPalette
    
    const datasets = categoriesArray.map((cat, i) => ({
      label: cat.label,
      backgroundColor: COLORS[i % COLORS.length],
    borderRadius: 6,
    data: [cat.prev, cat.current]
    }))
    
    const chartData = {
      labels: [overviewPrevMonthLabel.value, `${overviewMonthLabel.value}`],
      datasets
    }
    
    overviewSpendingTrendsData.value = chartData

    // Cache result for 3 minutes
    try {
      sessionStorage.setItem(CACHE_KEY, JSON.stringify({
        data: {
          chartData,
          currentTotal: overviewSpendingTotal.value,
          prevTotal: overviewSpendingPrevTotal.value,
          prevMonthLabel: overviewPrevMonthLabel.value
        },
        timestamp: Date.now()
      }))
    } catch {}
  } catch (error) {
    console.error('Error updating spending trends:', error)
    overviewSpendingTrendsData.value = { labels: [], datasets: [] }
    overviewSpendingTotal.value = 0
    overviewSpendingPrevTotal.value = 0
  }
}

// Mini net worth chart HTML tooltip (lets it overflow the canvas bounds)
let miniTooltipEl: HTMLDivElement | null = null
let miniTooltipMouseMoveHandler: ((e: MouseEvent) => void) | null = null
let miniTooltipCanvas: HTMLCanvasElement | null = null
let miniTooltipMobileCleanup: (() => void) | null = null

const getMiniTooltipEl = () => {
  if (miniTooltipEl && document.body.contains(miniTooltipEl)) return miniTooltipEl
  const el = document.createElement('div')
  el.style.position = 'fixed'
  el.style.pointerEvents = 'none'
  el.style.zIndex = '9999'
  el.style.transition = 'opacity 80ms ease-out'
  document.body.appendChild(el)
  miniTooltipEl = el
  return el
}

const renderMiniChartTooltip = (context: any) => {
  const { chart, tooltip } = context || {}
  const el = getMiniTooltipEl()
  const canvas = chart?.canvas as HTMLCanvasElement

  if (!tooltip || tooltip.opacity === 0) {
    el.style.opacity = '0'
    // Remove mousemove listener when tooltip hides
    if (miniTooltipMouseMoveHandler && miniTooltipCanvas) {
      miniTooltipCanvas.removeEventListener('mousemove', miniTooltipMouseMoveHandler)
      miniTooltipMouseMoveHandler = null
      miniTooltipCanvas = null
    }
    // Cleanup mobile dismiss handlers when tooltip hides
    if (miniTooltipMobileCleanup) {
      miniTooltipMobileCleanup()
      miniTooltipMobileCleanup = null
    }
    return
  }

  const isDark = document.documentElement.classList.contains('dark')
  const bg = isDark ? 'rgba(40, 40, 40, 0.95)' : 'rgba(255, 255, 255, 0.95)'
  const titleColor = isDark ? '#a1a1aa' : '#6b7280'
  const bodyColor = isDark ? '#f4f4f5' : '#111827'

  const dataPoint = tooltip.dataPoints?.[0]
  if (!dataPoint) {
    el.style.opacity = '0'
    return
  }

  const titleLines = tooltip.title || []
  const bodyLines = (tooltip.body || []).flatMap((b: any) => b.lines || [])

  const dataset = dataPoint.dataset || {}
  const bgColor = Array.isArray(dataset.backgroundColor)
    ? dataset.backgroundColor[dataPoint.dataIndex] ?? dataset.backgroundColor[0]
    : dataset.backgroundColor
  const color = dataset.pointBackgroundColor || dataset.borderColor || bgColor || '#45AAF2'

  el.style.background = bg
  el.style.border = 'none'
  el.style.borderRadius = '8px'
  el.style.boxShadow = isDark
    ? '0 10px 30px rgba(0,0,0,0.45)'
    : '0 10px 30px rgba(0,0,0,0.12)'
  el.style.padding = '6px 6px'
  el.style.minWidth = '90px'
  el.style.opacity = '1'
  el.style.fontFamily = 'Montserrat, sans-serif'
  el.style.fontSize = '12px'
  el.style.lineHeight = '1.45'
  el.style.color = bodyColor
  el.style.textAlign = 'center'

  // Clear existing content
  el.innerHTML = ''

  // Add title
  const titleDiv = document.createElement('div')
  titleDiv.style.display = 'flex'
  titleDiv.style.alignItems = 'center'
  titleDiv.style.gap = '8px'
  titleDiv.style.justifyContent = 'center'
  titleDiv.style.marginBottom = '4px'
  titleDiv.style.color = titleColor
  titleDiv.style.fontWeight = '600'
  titleDiv.style.fontSize = '11px'

  const colorSpan = document.createElement('span')
  colorSpan.style.display = 'inline-block'
  colorSpan.style.width = '12px'
  colorSpan.style.height = '12px'
  colorSpan.style.borderRadius = '3px'
  colorSpan.style.background = color
  colorSpan.style.flexShrink = '0'
  titleDiv.appendChild(colorSpan)

  const titleSpan = document.createElement('span')
  titleSpan.textContent = titleLines.join(' ')
  titleDiv.appendChild(titleSpan)

  el.appendChild(titleDiv)

  // Add body lines
  bodyLines.forEach((line: string) => {
    const bodyDiv = document.createElement('div')
    bodyDiv.style.fontWeight = '700'
    bodyDiv.textContent = line
    el.appendChild(bodyDiv)
  })

  const rect = canvas.getBoundingClientRect()
  const tooltipX = rect.left + (tooltip.caretX || 0)
  
  // Initial position
  const mouseY = chart._lastEvent?.y ?? (tooltip.caretY || 0)

  el.style.left = `${tooltipX}px`
  el.style.top = `${rect.top + mouseY - 24}px`
  el.style.transform = 'translate(-50%, -50%)'
  
  // Set up mousemove listener for real-time Y tracking
  if (!miniTooltipMouseMoveHandler && canvas) {
    miniTooltipCanvas = canvas
    miniTooltipMouseMoveHandler = (e: MouseEvent) => {
      if (miniTooltipEl && miniTooltipEl.style.opacity !== '0') {
        miniTooltipEl.style.top = `${e.clientY - 24}px`
      }
    }
    canvas.addEventListener('mousemove', miniTooltipMouseMoveHandler)
  }

  // Setup mobile tooltip dismiss behavior
  if (miniTooltipMobileCleanup) {
    miniTooltipMobileCleanup()
    miniTooltipMobileCleanup = null
  }

  if (canvas) {
    const dismissTooltip = () => {
      if (chart && chart.tooltip) {
        const tooltip = chart.tooltip as any
        tooltip.setActiveElements([], { x: 0, y: 0 })
        chart.update('none')
      }
    }

    miniTooltipMobileCleanup = setupMobileTooltipDismiss(
      el,
      canvas,
      dismissTooltip
    )
  }
}

// Helper function to get tooltip options that react to dark mode
const getMiniChartTooltipOptions = () => {
  const isDark = document.documentElement.classList.contains('dark')
  return {
    // Disable canvas tooltip; use external HTML tooltip so it can overflow the chart
    enabled: false,
    external: renderMiniChartTooltip,
    yAlign: 'bottom' as const,
    caretPadding: 8,
    backgroundColor: isDark ? 'rgba(40, 40, 40, 0.95)' : 'rgba(255, 255, 255, 0.95)',
    titleColor: isDark ? '#a1a1aa' : '#6b7280',
    bodyColor: isDark ? '#f4f4f5' : '#111827',
    padding: 12,
    cornerRadius: 8,
    displayColors: true,
    boxWidth: 12,
    boxHeight: 12,
    boxPadding: 6,
    animation: false as const,
    multiKeyBackground: 'transparent',
    titleFont: { family: 'Montserrat', size: 11, weight: 500 },
    bodyFont: { family: 'Montserrat', size: 13, weight: 600 },
    callbacks: {
      title: (items: any[]) => {
        if (items && items.length > 0) {
          return items[0].dataset.label || ''
        }
        return ''
      },
      label: (ctx: any) => formatCurrency(ctx.parsed.y),
      labelColor: (ctx: any) => {
        // For line charts, use borderColor or pointBackgroundColor instead of backgroundColor (which is transparent)
        const color = ctx.dataset.type === 'line' 
          ? (ctx.dataset.pointBackgroundColor || ctx.dataset.borderColor || ctx.dataset.backgroundColor)
          : (ctx.dataset.backgroundColor || ctx.dataset.borderColor)
        return {
          borderColor: 'transparent',
          backgroundColor: color,
          borderWidth: 0,
          borderRadius: 2
        }
      }
    }
  }
}

const updateMiniNetWorthChart = async () => {
  try {
    await nextTick()
    
    if (!miniNetWorthChartRef.value) {
      if (miniNwRetryCount < 10) {
        miniNwRetryCount++
        if (miniNwRetryTimer !== null) window.clearTimeout(miniNwRetryTimer)
        miniNwRetryTimer = window.setTimeout(() => { void updateMiniNetWorthChart() }, UI_DELAYS.LONG)
      }
      return
    }
    
    const canvas = miniNetWorthChartRef.value as HTMLCanvasElement
    if (!canvas.isConnected) {
      await nextTick()
      if (!canvas.isConnected) {
        // Proceed anyway; ChartJS can render to an off-DOM canvas
      }
    }
    
    // Get net worth data for this month and last month
    const year = overviewMonth.value.getFullYear()
    const month = overviewMonth.value.getMonth()
    
    const lastMonthStart = new Date(Date.UTC(year, month - 1, 1))
    const currentMonthStart = new Date(Date.UTC(year, month, 1))
    const fromYmd = lastMonthStart.toISOString().split('T')[0]

    if (!auth.user) {
      return
    }

    let nwData = await supabaseRequest<Array<{ month: string; net_worth?: number; assets?: number; debts?: number; net_worth_encrypted?: string; assets_encrypted?: string; debts_encrypted?: string }>>(
      client => client
        .from('net_worth_history')
        .select('month, net_worth_encrypted, assets_encrypted, debts_encrypted')
        .eq('user_id', auth.user!.id)  // EXPLICIT user filter
        .gte('month', fromYmd)
        .order('month', { ascending: true }),
      { context: 'statistics.miniNetWorthChart', retries: 1 }
    ) || []

    // Decrypt results
    if (nwData.length > 0) {
      try {
        const fieldsToDecrypt: EncryptableField[] = ['assets', 'debts', 'net_worth']
        nwData = await encryption.decryptBatch(nwData as unknown as Record<string, unknown>[], fieldsToDecrypt, auth.user!.id) as typeof nwData
      } catch {}
    }

    // Build data points
    const dataPoints: Array<{ label: string; assets: number; debts: number; netWorth: number }> = []

    // Add last month if available
    const lastMonthData = nwData.find(p => p.month === lastMonthStart.toISOString().split('T')[0])
    if (lastMonthData) {
      dataPoints.push({
        label: lastMonthStart.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' }),
        assets: Number(lastMonthData.assets || 0),
        debts: Number(lastMonthData.debts || 0),
        netWorth: Number(lastMonthData.net_worth || 0)
      })
    }
    
    // Add current month
    if (isCurrentMonth.value) {
      dataPoints.push({
        label: currentMonthStart.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' }),
        assets: Number(liveAssets.value || 0),
        debts: Number(liveDebts.value || 0),
        netWorth: Number(liveNetWorth.value || 0)
      })
    } else {
      const currentMonthData = (nwData || []).find(p => p.month === currentMonthStart.toISOString().split('T')[0])
      if (currentMonthData) {
        dataPoints.push({
          label: currentMonthStart.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' }),
          assets: Number(currentMonthData.assets || 0),
          debts: Number(currentMonthData.debts || 0),
          netWorth: Number(currentMonthData.net_worth || 0)
        })
      }
    }
    const labels = dataPoints.map(p => p.label)
    const assetsData = dataPoints.map(p => p.assets)
    const debtsData = dataPoints.map(p => p.debts)
    const netWorthData = dataPoints.map(p => p.netWorth)
    
    // If chart already exists, update data and tooltip options instead of recreating
    if (miniNetWorthChartInstance && miniNetWorthChartInstance.options && miniNetWorthChartInstance.options.plugins) {
      miniNetWorthChartInstance.data.labels = labels
      miniNetWorthChartInstance.data.datasets[0].data = debtsData
      miniNetWorthChartInstance.data.datasets[1].data = assetsData
      miniNetWorthChartInstance.data.datasets[2].data = netWorthData
      // Update tooltip options to reflect current dark mode
      const tooltipOptions = getMiniChartTooltipOptions()
      const tooltip = miniNetWorthChartInstance.options.plugins.tooltip
      if (tooltip) {
        Object.assign(tooltip as any, tooltipOptions)
      }
      miniNetWorthChartInstance.update('none') // Update without animation
      return
    }
    
    // Destroy old chart if it exists (only if we're recreating)
    if (miniNetWorthChartInstance) {
      try {
        miniNetWorthChartInstance.destroy()
      } catch (e) {
        // no-op
      }
      miniNetWorthChartInstance = null
    }
    
    // Extra safety: Check if Chart.js thinks this canvas is in use
    // @ts-ignore - accessing Chart.js internal registry
    if (ChartJS.getChart(canvas)) {
      try {
        // @ts-ignore
        ChartJS.getChart(canvas)?.destroy()
      } catch (e) {
        // no-op
      }
    }
    
    // Create new mixed chart (bars + line) - only on initial load
    miniNetWorthChartInstance = new ChartJS(miniNetWorthChartRef.value as HTMLCanvasElement, {
      type: 'bar',
      data: {
        labels,
        datasets: [
          {
            type: 'bar' as const,
            label: 'Debts',
            backgroundColor: '#FC5C65',
            data: debtsData,
            borderRadius: 6,
            barThickness: 20,
            order: 1
          },
          {
            type: 'bar' as const,
            label: 'Assets',
            backgroundColor: '#45AAF2',
            data: assetsData,
            borderRadius: 6,
            barThickness: 20,
            order: 2
          },
          {
            type: 'line' as const,
            label: 'Net Worth',
            borderColor: '#2BCBBA',
            backgroundColor: 'rgba(43,203,186,0.2)',
            data: netWorthData,
            tension: 0.3,
            pointRadius: 4,
            pointBackgroundColor: '#2BCBBA',
            borderWidth: 2,
            order: 0
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false as const,
        plugins: {
          legend: { display: false },
          tooltip: getMiniChartTooltipOptions()
        },
        scales: {
          x: {
            display: true,
            grid: { display: false },
            ticks: {
              font: { size: 10 }
            }
          },
          y: {
            display: false,
            grid: {
              display: true,
              color: document.documentElement.classList.contains('dark') ? '#404040' : '#e5e7eb'
            },
            ticks: {
              maxTicksLimit: 4
            }
          }
        }
      }
    })
    // Reset retry state on success
    miniNwRetryCount = 0
    if (miniNwRetryTimer !== null) {
      window.clearTimeout(miniNwRetryTimer)
      miniNwRetryTimer = null
    }
  } catch (err) {
    // no-op
  }
}

const updateOverviewRealtimeChart = async () => {
  const year = overviewMonth.value.getFullYear()
  const month = overviewMonth.value.getMonth()

  // Call new dedicated monthly function
  const points = await buildMonthlyOverviewSeries(year, month)

  const labels = points.map((p: any) => p.t)
  const values = points.map((p: any) => p.v)

  // For current month, ensure today's value uses live net worth
  // Find today's data point by matching the local date (timezone-aware)
  if (isCurrentMonth.value && values.length > 0) {
    const today = new Date()
    const todayYear = today.getFullYear()
    const todayMonth = today.getMonth()
    const todayDay = today.getDate()

    // Find index where label matches today's local date
    const todayIndex = labels.findIndex((label: string) => {
      if (!label) return false
      const labelDate = new Date(label)
      return labelDate.getFullYear() === todayYear &&
             labelDate.getMonth() === todayMonth &&
             labelDate.getDate() === todayDay
    })

    if (todayIndex >= 0) {
      values[todayIndex] = Number(liveNetWorth.value || 0)
    }
  }

  // PRE-CALCULATE baseline adjustment BEFORE setting values to avoid visual jump
  // Only adjust if we have cached gains (adjustment is meaningful)
  const monthKey = new Date(Date.UTC(year, month, 1)).toISOString()
  const monthDataCached = monthlyPerformance.value.find(m => m.monthKey === monthKey)
  const hasCachedGains = !!(monthDataCached && monthDataCached.pnl !== undefined)

  // Skip baseline adjustment on the very first day (only 1 data point)
  const nonNullCount = values.filter(v => v !== null && typeof v === 'number').length

  if (hasCachedGains && values.length > 0 && nonNullCount > 1) {
    // Calculate baseline adjustment (same logic as adjustChartBaseline)
    let endNetWorth: number
    if (isCurrentMonth.value) {
      endNetWorth = Number(liveNetWorth.value || 0)
    } else {
      // Find the last non-null value in the chart (month-end)
      let lastValue = null
      for (let i = values.length - 1; i >= 0; i--) {
        const val = values[i]
        if (val !== null && typeof val === 'number' && isFinite(val)) {
          lastValue = val
          break
        }
      }
      endNetWorth = lastValue || Number(liveNetWorth.value || 0)
    }

    const netIncome = overviewNetIncome.value
    const firstValRaw = values[0]
    const oldFirstValue = (typeof firstValRaw === 'number' && isFinite(firstValRaw)) ? firstValRaw : null
    const calculatedBaseline = endNetWorth - netIncome

    // Apply adjustment if reasonable
    if (calculatedBaseline > 0 && oldFirstValue != null && Math.abs(calculatedBaseline - oldFirstValue) <= oldFirstValue * 0.5) {
      values[0] = calculatedBaseline
    }
  }

  // NOW set the chart values - they already have the correct baseline!
  overviewRtLabels.value = labels
  overviewRtValues.value = values
}

// Adjust chart baseline for perfect sync with Net Income
// Simple formula: Baseline = End Net Worth - Net Income
// NOTE: This is kept for background portfolio refresh, but normally baseline is pre-calculated
const adjustChartBaseline = () => {
  if (overviewRtValues.value.length === 0) return

  // Skip baseline adjustment on the very first day (only 1 data point)
  // On day 1, the single point IS both the baseline and current value
  // Adjusting it would incorrectly modify the only data point we have
  const nonNullCount = overviewRtValues.value.filter(v => v !== null && typeof v === 'number').length
  if (nonNullCount <= 1) return

  // For current month: use live net worth
  // For past months: use the last data point in the chart (month-end value)
  let endNetWorth: number
  if (isCurrentMonth.value) {
    endNetWorth = Number(liveNetWorth.value || 0)
  } else {
    // Find the last non-null value in the chart (month-end)
    let lastValue = null
    for (let i = overviewRtValues.value.length - 1; i >= 0; i--) {
      const val = overviewRtValues.value[i]
      if (val !== null && typeof val === 'number' && isFinite(val)) {
        lastValue = val
        break
      }
    }
    endNetWorth = lastValue || Number(liveNetWorth.value || 0)
  }

  const netIncome = overviewNetIncome.value
  const firstValRaw = overviewRtValues.value[0]
  const oldFirstValue = (typeof firstValRaw === 'number' && isFinite(firstValRaw)) ? firstValRaw : null
  const calculatedBaseline = endNetWorth - netIncome

  // Defensive check: if baseline seems unreasonable, skip
  if (calculatedBaseline <= 0 || oldFirstValue == null || Math.abs(calculatedBaseline - oldFirstValue) > oldFirstValue * 0.5) {
    return
  }

  // Make the adjustment
  const newValues = [...overviewRtValues.value]
  newValues[0] = calculatedBaseline
  overviewRtValues.value = newValues
}

// NOTE: miniNetWorthChartInstance and tooltip cleanup consolidated in onBeforeUnmount at end of file

// Watch for tab change to load data
watch(activeTab, async (tab) => {
  if (tab === 'achievements') {
    await initializeAchievements()
    // Ensure categories are loaded
    if (!budgetCategories.value || budgetCategories.value.length === 0) {
      await fetchCategories()
    }
    
    // Only recalculate if stale (Improvement #1: Freshness Check)
    const now = new Date()
    const needsRecalculation = !lastAchievementCheck.value || 
      (now.getTime() - lastAchievementCheck.value.getTime()) > ACHIEVEMENT_CACHE_TTL
      
    if (needsRecalculation) {
      // Check achievements with fresh stats
      const stats = await buildUserStats()
      await checkAchievements(stats)
      lastAchievementCheck.value = now
    }
  }
  if (tab === 'overview') {
    // Wait for accounts, accountTypes, AND price refreshes to complete
    if (!accounts.value || accounts.value.length === 0 || !accountTypes.value || accountTypes.value.length === 0) {
      await nextTick()
      let attempts = 0
      while ((!accounts.value || accounts.value.length === 0 || !accountTypes.value || accountTypes.value.length === 0) && attempts < 20) {
        await new Promise(resolve => setTimeout(resolve, UI_DELAYS.MEDIUM))
        attempts++
      }
    }

    if (pricesRefreshing.value) {
      let priceAttempts = 0
      while (pricesRefreshing.value && priceAttempts < 50) {
        await new Promise(resolve => setTimeout(resolve, UI_DELAYS.MEDIUM))
        priceAttempts++
      }
    }

    await new Promise(resolve => setTimeout(resolve, UI_DELAYS.STANDARD))
    await refreshOverview()
  }
  if (tab === 'spending') {
    await initializeSpending()
    await refreshTags()
  }
}) // Removed immediate: true - let onMounted/onActivated handle initial load

// Reactive dark mode state for computed chart options
const isDarkMode = ref(document.documentElement.classList.contains('dark'))

// Watch for dark mode changes and update charts
let darkModeObserver: MutationObserver | null = null
onMounted(() => {
  // Watch for dark mode class changes on document element
  darkModeObserver = new MutationObserver(() => {
    // Update reactive ref to trigger computed property updates
    isDarkMode.value = document.documentElement.classList.contains('dark')
    
    // Update mini chart tooltip if it exists
    if (miniNetWorthChartInstance && miniNetWorthChartInstance.options && miniNetWorthChartInstance.options.plugins) {
      const tooltip = miniNetWorthChartInstance.options.plugins.tooltip
      if (tooltip) {
        const tooltipOptions = getMiniChartTooltipOptions()
        Object.assign(tooltip as any, tooltipOptions)
        miniNetWorthChartInstance.update('none')
      }
    }
    
    // Update investment chart hover colors for new theme (replace object to trigger reactivity)
    const chartData = overviewInvestmentsChartData.value
    if (chartData.datasets?.[0]?.data) {
      const data = chartData.datasets[0].data as number[]
      const isDark = isDarkMode.value
      const greenHover = isDark ? '#5DD9CC' : '#26B8A8'
      const redHover = isDark ? '#FD8A91' : '#F04D56'
      // Create a new object to trigger Vue reactivity
      overviewInvestmentsChartData.value = {
        ...chartData,
        datasets: [{
          ...chartData.datasets[0],
          hoverBackgroundColor: data.map((v: number) => v >= 0 ? greenHover : redHover)
        }]
      }
    }
  })
  
  darkModeObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['class']
  })
})

/**
 * CONSOLIDATED CLEANUP - All timers, observers, event listeners, charts, and channels
 * Centralized here to prevent memory leaks from fragmented cleanup across multiple onUnmounted blocks
 */
onBeforeUnmount(() => {
  // Clear all timers
  const timers = [rtTimer, portfolioRtTimer, dayRolloverTimer, txRefreshTimer, accountsRefreshTimer, miniNwRetryTimer]
  for (const timer of timers) {
    if (timer !== null) window.clearTimeout(timer)
  }
  rtTimer = null
  portfolioRtTimer = null
  dayRolloverTimer = null
  txRefreshTimer = null
  accountsRefreshTimer = null
  miniNwRetryTimer = null
  
  // Remove event listeners
  document.removeEventListener('visibilitychange', handleChartVisibilityChange)
  window.removeEventListener('resize', recalcProjScale)
  window.removeEventListener('resize', updateStatisticsScrollState)
  
  // Clean up statistics nav scroll fade observers
  if (statisticsNav.value && (statisticsNav.value as any).__resizeObserver) {
    ;(statisticsNav.value as any).__resizeObserver.disconnect()
  }
  
  // Disconnect all observers
  if (observer) {
    observer.disconnect()
    observer = null
  }
  if (darkModeObserver) {
    darkModeObserver.disconnect()
    darkModeObserver = null
  }
  
  // Close broadcast channels
  if (chartRefreshBC) {
    chartRefreshBC.close()
    chartRefreshBC = null
  }
  if (mainRefreshBC) {
    mainRefreshBC.close()
    mainRefreshBC = null
  }
  
  // Destroy chart instances
  if (miniNetWorthChartInstance) {
    miniNetWorthChartInstance.destroy()
    miniNetWorthChartInstance = null
  }
  
  // Clean up tooltip elements and mobile dismiss handlers
  if (dailySpendingMobileCleanup) {
    dailySpendingMobileCleanup()
    dailySpendingMobileCleanup = null
  }
  if (overviewSpendingTrendsMobileCleanup) {
    overviewSpendingTrendsMobileCleanup()
    overviewSpendingTrendsMobileCleanup = null
  }
  if (miniTooltipMobileCleanup) {
    miniTooltipMobileCleanup()
    miniTooltipMobileCleanup = null
  }
  if (miniTooltipEl) {
    try { miniTooltipEl.remove() } catch {}
    miniTooltipEl = null
  }
  if (dailySpendingTooltipEl) {
    try { dailySpendingTooltipEl.remove() } catch {}
    dailySpendingTooltipEl = null
  }
  if (overviewSpendingTrendsTooltipEl) {
    try { overviewSpendingTrendsTooltipEl.remove() } catch {}
    overviewSpendingTrendsTooltipEl = null
  }
})
</script>

<style scoped>
/* statistics-tab-active styles moved to main.css for global availability in child components */

/* Hide range selector buttons in overview chart - we always show current month only */
.overview-rt-chart :deep(.flex.items-center.gap-2) {
  display: none;
}

/* Fix chart height to prevent overflow - override component's h-[70vh] min-h-[440px] */
.overview-rt-chart :deep(> div) {
  height: 380px !important;
  min-height: 380px !important;
  max-height: 380px !important;
}

.overview-rt-chart :deep(> div > div) {
  height: 380px !important;
  min-height: 380px !important;
  max-height: 380px !important;
}

/* Portfolio tab: reduce chart heights to account for header row */
/* ⬇️ Adjust this value to change all portfolio chart card heights */
/* Only apply fixed heights on desktop (above 765px) */
@media (min-width: 766px) {
  .portfolio-chart-row {
    --portfolio-card-height: 658px;
    align-items: stretch;
  }

  .portfolio-performance-chart,
  .portfolio-realtime-chart,
  .portfolio-composition-chart {
    height: var(--portfolio-card-height);
    overflow: hidden;
  }

  .portfolio-performance-chart :deep(.h-\[70vh\]),
  .portfolio-realtime-chart :deep(.h-\[70vh\]) {
    height: calc(var(--portfolio-card-height) - 70px) !important;
    min-height: unset !important;
  }

  .portfolio-composition-chart :deep(.h-\[50vh\]) {
    height: calc(var(--portfolio-card-height) - 90px) !important;
    min-height: unset !important;
  }

  .portfolio-chart-row :deep(aside) {
    height: var(--portfolio-card-height);
    display: flex;
    flex-direction: column;
  }

  .portfolio-chart-row :deep(aside > .card) {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-height: 0;
    max-height: 100%;
  }

  .portfolio-chart-row :deep(aside .max-h-\[70vh\]) {
    max-height: none;
    flex: 1;
    min-height: 0;
    overflow-y: auto;
  }

  .portfolio-chart-row :deep(aside .flex-1.min-h-0) {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
  }
}

/* Hover effect for monthly rows in cashflow sidebar */
.monthly-row:hover {
  background-color: #dde1e7;
}

:root.dark .monthly-row:hover {
  background-color: rgb(31 41 55); /* gray-800 */
}
</style>