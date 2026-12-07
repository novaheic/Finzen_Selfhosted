<template>
  <!-- Scrollable backdrop with modal that maintains appearance on all screen sizes -->
  <div 
    class="fixed inset-0 bg-[#E9E9E9]/80 dark:bg-[#121212]/80 backdrop-blur-sm z-[100]
           flex items-start sm:items-center justify-center p-4 sm:p-6
           overflow-y-auto"
    @mousedown.self="handleBackdropMouseDown" 
    @mouseup.self="handleBackdropMouseUp">
    <div class="bg-[#ECECEC] dark:bg-[#1B1B1B] rounded-[15px] shadow-[2px_4px_25px_0px_rgba(0,0,0,0.12)] dark:shadow-[2px_4px_30px_0px_rgba(0,0,0,0.09)] w-full max-w-md border-0
                lg:max-h-[90vh] lg:flex lg:flex-col
                my-4 sm:my-0">
      <!-- Fixed Header -->
      <div class="flex justify-between items-center px-8 pt-8 pb-4 border-0">
        <h2 class="text-xl font-montserrat font-semibold text-black dark:text-white border-0">
          {{ props.accountToEdit ? 'Edit Account' : 'Add New Account' }}
        </h2>
        <button
          @click="$emit('close')"
          class="text-black/60 dark:text-white/60 hover:text-black dark:hover:text-white text-2xl font-bold leading-none border-0 transition-colors"
        >
          ×
        </button>
      </div>

      <form @submit.prevent="handleSubmit" class="border-0 lg:flex lg:flex-col lg:flex-1 lg:min-h-0">
        <!-- Scrollable Form Content with scroll indicators (desktop only) -->
        <div class="relative lg:flex-1 lg:min-h-0 lg:flex lg:flex-col">
          <!-- Shadow overlays (positioned above scroll content) - Desktop only -->
          <div class="pointer-events-none absolute inset-x-0 top-0 h-6 z-10 scroll-shadow-top transition-opacity duration-200 hidden lg:block" :class="canScrollUp ? 'opacity-100' : 'opacity-0'" />
          <div class="pointer-events-none absolute inset-x-0 bottom-0 h-6 z-10 scroll-shadow-bottom transition-opacity duration-200 hidden lg:block" :class="canScrollDown ? 'opacity-100' : 'opacity-0'" />
          <!-- Scroll container - overflow only on desktop, natural height on mobile -->
          <div
            ref="scrollContainerRef"
            class="px-8 space-y-4 border-0
                   lg:flex-1 lg:min-h-0 lg:overflow-y-auto"
            @scroll="handleScroll"
            @focusin="handleFocusIn"
            @keydown="handleKeyDown"
          >
        <!-- Account Name -->
        <div class="border-0 pb-1">
          <label class="block text-sm font-montserrat font-medium text-black/80 dark:text-white/80 mb-2 border-0">
            Account Name *
          </label>
          <input
            ref="nameInputRef"
            v-model="form.name"
            type="text"
            :placeholder="accountNamePlaceholder"
            :class="[
              'input w-full h-10 text-sm placeholder:text-black/50 dark:placeholder:text-white/50 font-montserrat font-medium border-0 bg-[#F9F9F9] dark:bg-[#111111]',
              isNameInvalid ? 'ring-2 ring-red-500' : ''
            ]"
          />
          <p v-if="isNameInvalid" class="text-red-600 dark:text-red-400 text-xs font-montserrat font-medium mt-1.5 border-0">
            Name is required
          </p>
        </div>

        <!-- Account Category (3 buttons) - Hidden in name-only mode -->
        <div v-if="!props.nameOnly" class="border-0">
          <label class="block text-sm font-montserrat font-medium text-black/80 dark:text-white/80 mb-2 border-0">
            Account Category *
          </label>
          <div class="grid grid-cols-3 gap-2 border-0">
            <button
              type="button"
              @click="selectAccountCategory('on_budget')"
              :class="[
                'px-3 py-2.5 text-sm font-montserrat font-semibold rounded-lg transition-all border-0',
                form.accountCategory === 'on_budget'
                  ? 'bg-green-100 dark:bg-green-900/30 text-green-800 dark:text-green-300 shadow-sm'
                  : 'bg-[#F9F9F9] dark:bg-[#111111] text-black/70 dark:text-white/70 hover:ring-1 hover:ring-black/15 dark:hover:ring-white/30'
              ]"
            >
              On-Budget
            </button>
            <button
              type="button"
              @click="selectAccountCategory('off_budget')"
              :class="[
                'px-3 py-2.5 text-sm font-montserrat font-semibold rounded-lg transition-all border-0',
                form.accountCategory === 'off_budget'
                  ? 'bg-blue-100 dark:bg-blue-900/30 text-blue-800 dark:text-blue-300 shadow-sm'
                  : 'bg-[#F9F9F9] dark:bg-[#111111] text-black/70 dark:text-white/70 hover:ring-1 hover:ring-black/15 dark:hover:ring-white/30'
              ]"
            >
              Off-Budget
            </button>
            <button
              type="button"
              @click="selectAccountCategory('investment')"
              :class="[
                'px-3 py-2.5 text-sm font-montserrat font-semibold rounded-lg transition-all border-0',
                form.accountCategory === 'investment'
                  ? 'bg-purple-100 dark:bg-purple-900/30 text-purple-800 dark:text-purple-300 shadow-sm'
                  : 'bg-[#F9F9F9] dark:bg-[#111111] text-black/70 dark:text-white/70 hover:ring-1 hover:ring-black/15 dark:hover:ring-white/30'
              ]"
            >
              Investment
            </button>
          </div>
          <div class="mt-2 text-xs font-montserrat font-normal text-black/60 dark:text-white/60 border-0">
            <span v-if="form.accountCategory === 'on_budget'">
              Day-to-day accounts - Affect budget
            </span>
            <span v-else-if="form.accountCategory === 'off_budget'">
              Savings/Debts - Don't affect budget
            </span>
            <span v-else-if="form.accountCategory === 'investment'">
              Portfolio tracking - Select asset type below
            </span>
            <span v-else>
              Select a category to continue
            </span>
          </div>
        </div>

        <!-- Asset Class Selection (for Investment accounts) -->
        <div v-if="!props.nameOnly && form.accountCategory === 'investment'" class="border-0">
          <label class="block text-sm font-montserrat font-medium text-black/80 dark:text-white/80 mb-2 border-0">
            Asset Class *
          </label>
          <div class="grid grid-cols-2 gap-2 pb-1 border-0">
            <button
              type="button"
              @click="selectAssetClass('stocks')"
              :class="[
                'px-3 py-2.5 text-sm font-montserrat font-semibold rounded-lg transition-all border-0',
                form.assetClass === 'stocks'
                  ? 'bg-purple-100 dark:bg-purple-900/30 text-purple-800 dark:text-purple-300 shadow-sm'
                  : 'bg-[#F9F9F9] dark:bg-[#111111] text-black/70 dark:text-white/70 hover:ring-1 hover:ring-black/15 dark:hover:ring-white/30',
                isAssetClassInvalid ? 'ring-2 ring-red-500' : ''
              ]"
            >
              📈 Stocks/ETFs
            </button>
            <button
              type="button"
              @click="selectAssetClass('crypto')"
              :class="[
                'px-3 py-2.5 text-sm font-montserrat font-semibold rounded-lg transition-all border-0',
                form.assetClass === 'crypto'
                  ? 'bg-orange-100 dark:bg-orange-900/30 text-orange-800 dark:text-orange-300 shadow-sm'
                  : 'bg-[#F9F9F9] dark:bg-[#111111] text-black/70 dark:text-white/70 hover:ring-1 hover:ring-black/15 dark:hover:ring-white/30',
                isAssetClassInvalid ? 'ring-2 ring-red-500' : ''
              ]"
            >
              ₿ Crypto
            </button>
            <button
              type="button"
              @click="selectAssetClass('commodities')"
              :class="[
                'px-3 py-2.5 text-sm font-montserrat font-semibold rounded-lg transition-all border-0',
                form.assetClass === 'commodities'
                  ? 'bg-yellow-100 dark:bg-yellow-900/30 text-yellow-800 dark:text-yellow-300 shadow-sm'
                  : 'bg-[#F9F9F9] dark:bg-[#111111] text-black/70 dark:text-white/70 hover:ring-1 hover:ring-black/15 dark:hover:ring-white/30',
                isAssetClassInvalid ? 'ring-2 ring-red-500' : ''
              ]"
            >
              🥇 Commodities
            </button>
            <button
              type="button"
              @click="selectAssetClass('forex')"
              :class="[
                'px-3 py-2.5 text-sm font-montserrat font-semibold rounded-lg transition-all border-0',
                form.assetClass === 'forex'
                  ? 'bg-indigo-100 dark:bg-indigo-900/30 text-indigo-800 dark:text-indigo-300 shadow-sm'
                  : 'bg-[#F9F9F9] dark:bg-[#111111] text-black/70 dark:text-white/70 hover:ring-1 hover:ring-black/15 dark:hover:ring-white/30',
                isAssetClassInvalid ? 'ring-2 ring-red-500' : ''
              ]"
            >
              💱 Forex
            </button>
          </div>
          <p v-if="isAssetClassInvalid" class="text-red-600 dark:text-red-400 text-xs font-montserrat font-medium mt-1.5 border-0">
            Please select an asset class
          </p>
        </div>

        <!-- Asset-Specific Fields -->
        <div v-if="!props.nameOnly && form.accountCategory === 'investment' && form.assetClass" class="border-0">
           <!-- Stocks: Searchable Symbol -->
           <div v-if="form.assetClass === 'stocks'" class="border-0">
             <label class="block text-sm font-montserrat font-medium text-black/80 dark:text-white/80 mb-2 border-0">
               Stock/ETF Search *
             </label>

             <!-- Only show search UI when no stock is selected -->
             <div v-if="!selectedStock">
               <!-- Popular Stocks Quick Select -->
               <div class="mb-3 border-0">
                 <p class="text-xs font-montserrat font-normal text-black/60 dark:text-white/60 mb-2 border-0">Popular stocks & ETFs:</p>
                 <div class="grid grid-cols-4 gap-2 border-0">
                   <button
                     v-for="stock in popularStocks"
                     :key="stock.symbol"
                     type="button"
                     @click="selectPopularStock(stock.symbol)"
                     :class="[
                       'px-2 py-1.5 text-xs font-montserrat font-semibold rounded transition-all flex items-center justify-center border-0',
                       isStockSelected(stock.symbol)
                         ? 'bg-purple-100 dark:bg-purple-900/30 text-purple-800 dark:text-purple-300 shadow-sm'
                         : 'bg-[#F9F9F9] dark:bg-[#111111] text-black/70 dark:text-white/70 hover:ring-1 hover:ring-black/15 dark:hover:ring-white/30'
                     ]"
                     :title="stock.name"
                     :disabled="stockSearchLoading"
                   >
                     {{ stock.symbol }}
                   </button>
                 </div>
               </div>

               <!-- Divider -->
               <div class="relative mb-3 border-0">
                 <div class="absolute inset-0 flex items-center border-0">
                   <div class="w-full h-px bg-black/10 dark:bg-white/10 border-0"></div>
                 </div>
                 <div class="relative flex justify-center text-xs font-montserrat font-normal text-black/60 dark:text-white/60 bg-[#ECECEC] dark:bg-[#1B1B1B] px-2 border-0">
                   or search all stocks
                 </div>
               </div>

               <div class="relative stock-search-container border-0 mb-3">
                 <input
                   ref="stockInputRef"
                   v-model="stockSearchQuery"
                   @input="handleStockSearch"
                   @focus="handleStockFocus"
                   @keydown="handleStockKeydown"
                   type="text"
                   placeholder="Search ticker, name, or ISIN (most accurate)"
                   :class="[
                     'input w-full h-10 text-sm placeholder:text-black/50 dark:placeholder:text-white/50 font-montserrat font-medium border-0 bg-[#F9F9F9] dark:bg-[#111111]',
                     isStockInvalid ? '!border-red-500 !ring-red-500' : ''
                   ]"
                   autocomplete="off"
                 />
               </div>

               <!-- Search Results Dropdown (Teleported) -->
              <Teleport to="body">
                <div
                  v-if="showStockResults && (stockSearchResults.length > 0 || stockSearchLoading)"
                  :style="stockDropdownStyle"
                  class="stock-search-dropdown bg-[#F9F9F9] dark:bg-[#111111] border-0 rounded-lg shadow-lg overflow-y-auto"
                >
                  <!-- Loading State -->
                  <div v-if="stockSearchLoading" class="p-3 text-center text-black/60 dark:text-white/60 border-0">
                    <div class="animate-spin h-4 w-4 border-2 border-purple-500 border-t-transparent rounded-full mx-auto"></div>
                    <span class="text-xs mt-1 font-montserrat">Searching...</span>
                  </div>

                  <!-- Search Results -->
                  <div v-else class="border-0">
                    <button
                      v-for="stock in stockSearchResults"
                      :key="stock.symbol"
                      type="button"
                      @click="selectStock(stock)"
                      class="w-full px-3 py-2 text-left hover:bg-[#F0F0F0] dark:hover:bg-[#1A1A1A] border-b border-black/10 dark:border-white/10 last:border-b-0 transition-colors"
                    >
                      <div class="flex justify-between items-start border-0">
                        <div class="flex-1 border-0">
                          <div class="font-montserrat font-semibold text-black dark:text-white text-sm border-0">{{ stock.symbol }}</div>
                          <div class="text-xs font-montserrat font-normal text-black/70 dark:text-white/70 truncate border-0">{{ stock.name }}</div>
                          <div class="text-xs font-montserrat font-normal text-black/50 dark:text-white/50 border-0">{{ stock.exchange }} • {{ stock.quoteType }}</div>
                        </div>
                        <div v-if="stock.regularMarketPrice" class="text-sm font-montserrat font-medium text-black/80 dark:text-white/80 ml-2 border-0">
                          {{ formatPrice(stock.regularMarketPrice, stock.currency) }}
                        </div>
                      </div>
                    </button>

                     <!-- No Results -->
                     <div v-if="stockSearchResults.length === 0 && stockSearchQuery.length > 2" class="p-3 text-center text-black/60 dark:text-white/60 text-sm font-montserrat border-0">
                       No stocks found for "{{ stockSearchQuery }}"
                     </div>
                   </div>
                 </div>
               </Teleport>

              <p v-if="isStockInvalid" class="text-red-600 dark:text-red-400 text-xs font-montserrat font-medium mt-1.5 border-0">
                Please select a stock or ETF
              </p>
             </div>

            <!-- Selected Stock Display -->
            <div v-if="selectedStock" class="mt-3 p-3 bg-purple-100 dark:bg-purple-900/30 rounded-lg border-0">
              <div class="flex justify-between items-start border-0">
                <div class="flex-1 border-0">
                  <div class="font-montserrat font-semibold text-purple-900 dark:text-purple-300 border-0">{{ selectedStock.name }} ({{ selectedStock.symbol }})</div>
                  <div class="text-sm font-montserrat font-normal text-purple-700 dark:text-purple-400 border-0">
                    <template v-if="stockPriceLoading">
                      <span class="animate-pulse">Loading price...</span>
                    </template>
                    <template v-else-if="stockPrice !== null">
                      {{ formatPrice(stockPrice, stockPriceCurrency || 'USD') }}
                    </template>
                    <template v-else>
                      <span class="text-red-500 dark:text-red-400">Price unavailable</span>
                    </template>
                  </div>
                </div>
                <button
                  type="button"
                  @click="clearSelectedStock"
                  class="text-purple-600 dark:text-purple-400 hover:text-purple-800 dark:hover:text-purple-200 text-sm font-montserrat font-medium ml-2 border-0 transition-colors"
                >
                  Change
                </button>
              </div>
            </div>
          </div>

          <!-- Crypto: Popular Cryptos + Searchable -->
          <div v-if="form.assetClass === 'crypto'" class="border-0">
            <label class="block text-sm font-montserrat font-medium text-black/80 dark:text-white/80 mb-2 border-0">
              Cryptocurrency *
            </label>

            <!-- Only show search UI when no crypto is selected -->
            <div v-if="!selectedCryptoCurrency">
              <!-- Popular Cryptos Quick Select -->
              <div class="mb-3 border-0">
                <p class="text-xs font-montserrat font-normal text-black/60 dark:text-white/60 mb-2 border-0">Popular cryptocurrencies:</p>
                <div class="grid grid-cols-4 gap-2 border-0">
                  <button
                    v-for="crypto in popularCryptos"
                    :key="crypto.symbol"
                    type="button"
                    @click="selectCryptoCurrency(crypto)"
                    :class="[
                      'px-2 py-1.5 text-xs font-montserrat font-semibold rounded transition-all flex items-center justify-center border-0',
                      isCryptoSelected(crypto.symbol)
                        ? 'bg-orange-100 dark:bg-orange-900/30 text-orange-800 dark:text-orange-300 shadow-sm'
                        : 'bg-[#F9F9F9] dark:bg-[#111111] text-black/70 dark:text-white/70 hover:ring-1 hover:ring-black/15 dark:hover:ring-white/30'
                    ]"
                    :title="crypto.name"
                  >
                    {{ crypto.symbol }}
                  </button>
                </div>
              </div>

              <!-- Divider -->
              <div class="relative mb-3 border-0">
                <div class="absolute inset-0 flex items-center border-0">
                  <div class="w-full h-px bg-black/10 dark:bg-white/10 border-0"></div>
                </div>
                <div class="relative flex justify-center text-xs font-montserrat font-normal text-black/60 dark:text-white/60 bg-[#ECECEC] dark:bg-[#1B1B1B] px-2 border-0">
                  or search all cryptocurrencies
                </div>
              </div>

               <!-- Search All Cryptos -->
               <div class="relative crypto-search-container border-0 mb-3">
                 <input
                   ref="cryptoInputRef"
                   v-model="cryptoSearchQuery"
                   @input="handleCryptoSearch"
                   @focus="handleCryptoFocus"
                   @keydown="handleCryptoKeydown"
                   type="text"
                   placeholder="Type to search 14,000+ cryptocurrencies..."
                   :class="[
                     'input w-full h-10 text-sm placeholder:text-black/50 dark:placeholder:text-white/50 font-montserrat font-medium border-0 bg-[#F9F9F9] dark:bg-[#111111]',
                     isCryptoInvalid ? '!border-red-500 !ring-red-500' : ''
                   ]"
                   autocomplete="off"
                 />
               </div>

               <!-- Crypto Search Results Dropdown (Teleported) -->
              <Teleport to="body">
                <div
                  v-if="showCryptoSearchResults && (filteredCryptos.length > 0 || cryptoSearchQuery.length > 0)"
                  :style="cryptoDropdownStyle"
                  class="crypto-search-dropdown bg-[#F9F9F9] dark:bg-[#111111] border-0 rounded-lg shadow-lg overflow-y-auto"
                >
                  <!-- Loading State -->
                  <div v-if="cryptoSearchLoading" class="p-3 text-center text-black/60 dark:text-white/60 border-0">
                    <div class="animate-spin h-4 w-4 border-2 border-orange-500 border-t-transparent rounded-full mx-auto"></div>
                    <span class="text-xs mt-1 font-montserrat">Searching...</span>
                  </div>

                  <!-- Show Search Results -->
                  <div v-else-if="filteredCryptos.length > 0" class="border-0">
                    <button
                      v-for="crypto in filteredCryptos.slice(0, 50)"
                      :key="crypto.id"
                      type="button"
                      @click="selectCryptoCurrency(crypto)"
                      class="w-full px-3 py-2 text-left hover:bg-[#F0F0F0] dark:hover:bg-[#1A1A1A] border-b border-black/10 dark:border-white/10 last:border-b-0 transition-colors"
                    >
                      <div class="flex justify-between items-center border-0">
                        <div class="flex items-center space-x-3 border-0">
                          <img
                            v-if="crypto.thumb"
                            :src="crypto.thumb"
                            :alt="crypto.name"
                            class="w-6 h-6 rounded-full border-0"
                          />
                          <div class="flex-1 border-0">
                            <div class="font-montserrat font-semibold text-black dark:text-white text-sm border-0">{{ crypto.symbol }}</div>
                            <div class="text-xs font-montserrat font-normal text-black/70 dark:text-white/70 truncate border-0">{{ crypto.name }}</div>
                          </div>
                        </div>
                      </div>
                    </button>

                    <!-- Show count if many results -->
                    <div v-if="filteredCryptos.length > 50" class="p-2 text-xs font-montserrat font-normal text-black/60 dark:text-white/60 text-center border-t border-black/10 dark:border-white/10">
                      Showing 50 of {{ filteredCryptos.length }} cryptocurrencies. Keep typing to narrow results.
                    </div>
                  </div>

                  <!-- No Results -->
                  <div v-else-if="cryptoSearchQuery.length > 2" class="p-3 text-center text-black/60 dark:text-white/60 text-sm font-montserrat border-0">
                    No cryptocurrencies found for "{{ cryptoSearchQuery }}"
                  </div>

                   <!-- Initial State -->
                   <div v-else-if="cryptoSearchQuery.length === 0" class="p-3 text-center text-black/60 dark:text-white/60 text-sm font-montserrat border-0">
                     Type to search through 14,000+ supported cryptocurrencies
                   </div>
                 </div>
               </Teleport>

              <p v-if="isCryptoInvalid" class="text-red-600 dark:text-red-400 text-xs font-montserrat font-medium mt-1.5 border-0">
                Please select a cryptocurrency
              </p>
            </div>

            <!-- Selected Crypto Display -->
            <div v-if="selectedCryptoCurrency" class="mt-3 p-3 bg-orange-100 dark:bg-orange-900/30 rounded-lg border-0">
              <div class="flex justify-between items-start border-0">
                <div class="flex-1 border-0">
                  <div class="font-montserrat font-semibold text-orange-900 dark:text-orange-300 border-0">{{ selectedCryptoCurrency.name }} ({{ selectedCryptoCurrency.symbol }})</div>
                  <div class="text-sm font-montserrat font-normal text-orange-700 dark:text-orange-400 border-0">
                    <template v-if="cryptoPriceLoading">
                      <span class="animate-pulse">Loading price...</span>
                    </template>
                    <template v-else-if="cryptoPrice !== null">
                      {{ getCurrencySymbol(primaryCurrency) || primaryCurrency }}{{ cryptoPrice.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 8 }) }}
                    </template>
                    <template v-else>
                      <span class="text-red-500 dark:text-red-400">Price unavailable</span>
                    </template>
                  </div>
                </div>
                <button
                  type="button"
                  @click="clearSelectedCryptoCurrency"
                  class="text-orange-600 dark:text-orange-400 hover:text-orange-800 dark:hover:text-orange-200 text-sm font-montserrat font-medium ml-2 border-0 transition-colors"
                >
                  Change
                </button>
              </div>
            </div>
          </div>

          <!-- Commodities: Popular Metals -->
          <div v-if="form.assetClass === 'commodities'" class="border-0">
            <label class="block text-sm font-montserrat font-medium text-black/80 dark:text-white/80 mb-2 border-0">
              Precious Metal *
            </label>
            
            <!-- Popular Metals Quick Select -->
            <div class="mb-3 border-0">
              <p class="text-xs font-montserrat font-normal text-black/60 dark:text-white/60 mb-2 border-0">Popular precious metals:</p>
              <div class="grid grid-cols-2 gap-2 border-0">
                <button
                  v-for="metal in popularMetals"
                  :key="metal.symbol"
                  type="button"
                  @click="selectPreciousMetal(metal)"
                  :class="[
                    'px-3 py-2.5 text-sm font-montserrat font-semibold rounded transition-all border-0',
                    selectedPreciousMetal?.symbol === metal.symbol
                      ? 'bg-yellow-100 dark:bg-yellow-900/30 text-yellow-800 dark:text-yellow-300 shadow-sm'
                      : 'bg-[#F9F9F9] dark:bg-[#111111] text-black/70 dark:text-white/70 hover:ring-1 hover:ring-black/15 dark:hover:ring-white/30',
                    isCommodityInvalid ? 'ring-2 ring-red-500' : ''
                  ]"
                  :title="`${metal.name} - $${metal.price_per_gram.toFixed(2)}/gram`"
                >
                  {{ metal.name }}
                </button>
              </div>
              
              <!-- Loading State -->
              <div v-if="commodityLoading && popularMetals.length === 0" class="text-center py-4 border-0">
                <div class="animate-spin h-6 w-6 border-2 border-yellow-500 border-t-transparent rounded-full mx-auto"></div>
                <span class="text-xs font-montserrat font-normal text-black/60 dark:text-white/60 mt-2 border-0">Loading metals...</span>
              </div>
              </div>
            
            <p v-if="isCommodityInvalid" class="text-red-600 dark:text-red-400 text-xs font-montserrat font-medium mt-1.5 border-0">
              Please select a precious metal
            </p>

            <!-- Selected Metal Display -->
            <div v-if="selectedPreciousMetal" class="mt-3 p-3 bg-yellow-100 dark:bg-yellow-900/30 rounded-lg border-0">
              <div class="flex justify-between items-start border-0">
                <div class="flex-1 border-0">
                  <div class="font-montserrat font-semibold text-yellow-900 dark:text-yellow-300 border-0">{{ selectedPreciousMetal.name }} ({{ selectedPreciousMetal.symbol }})</div>
                  <div class="text-sm font-montserrat font-normal text-yellow-700 dark:text-yellow-400 border-0">
                    <template v-if="convertedPriceLoading">
                      <span class="animate-pulse">Loading price...</span>
                    </template>
                    <template v-else-if="convertedPricePerGram !== null">
                      {{ getCurrencySymbol(primaryCurrency) || primaryCurrency }}{{ convertedPricePerGram.toFixed(2) }} per gram
                    </template>
                    <template v-else>
                      <span class="text-red-500 dark:text-red-400">Price unavailable</span>
                    </template>
                  </div>
                </div>
                <button
                  type="button"
                  @click="clearSelectedPreciousMetal"
                  class="text-yellow-600 dark:text-yellow-400 hover:text-yellow-800 dark:hover:text-yellow-200 text-sm font-montserrat font-medium ml-2 border-0 transition-colors"
                >
                  Change
                </button>
              </div>
            </div>
            
            <p class="text-xs font-montserrat font-normal text-black/60 dark:text-white/60 mt-2 border-0">
              Enter amount in grams for precise tracking. Prices update in real-time.
            </p>
          </div>

                            <!-- Forex: Foreign Currency -->
          <div v-if="form.assetClass === 'forex'" class="border-0">
            <label class="block text-sm font-montserrat font-medium text-black/80 dark:text-white/80 mb-2 border-0">
              Foreign Currency *
            </label>

            <!-- Only show search UI when no forex currency is selected -->
            <div v-if="!selectedForexCurrency">
              <!-- Popular Currencies Quick Select -->
              <div class="mb-3 border-0">
                <p class="text-xs font-montserrat font-normal text-black/60 dark:text-white/60 mb-2 border-0">Popular currencies:</p>
                <div class="grid grid-cols-4 gap-2 border-0">
                  <button
                    v-for="currency in popularForexCurrencies"
                    :key="currency.code"
                    type="button"
                    @click="selectForexCurrency(currency)"
                    :class="[
                      'px-2 py-1.5 text-xs font-montserrat font-semibold rounded transition-all border-0',
                      isForexSelected(currency.code)
                        ? 'bg-indigo-100 dark:bg-indigo-900/30 text-indigo-800 dark:text-indigo-300 shadow-sm'
                        : 'bg-[#F9F9F9] dark:bg-[#111111] text-black/70 dark:text-white/70 hover:ring-1 hover:ring-black/15 dark:hover:ring-white/30'
                    ]"
                  >
                    {{ currency.code }}
                  </button>
                </div>
              </div>

              <!-- Divider -->
              <div class="relative mb-3 border-0">
                <div class="absolute inset-0 flex items-center border-0">
                  <div class="w-full h-px bg-black/10 dark:bg-white/10 border-0"></div>
                </div>
                <div class="relative flex justify-center text-xs font-montserrat font-normal text-black/60 dark:text-white/60 bg-[#ECECEC] dark:bg-[#1B1B1B] px-2 border-0">
                  or search all currencies
                </div>
              </div>

               <!-- Search All Currencies -->
               <div class="relative forex-currency-container border-0 mb-3">
                 <input
                   ref="forexInputRef"
                   v-model="forexSearchQuery"
                   @input="handleForexCurrencySearch"
                   @focus="handleForexFocus"
                   @keydown="handleForexKeydown"
                   type="text"
                   placeholder="Type to search all 160+ currencies..."
                   :class="[
                     'input w-full h-10 text-sm placeholder:text-black/50 dark:placeholder:text-white/50 font-montserrat font-medium border-0 bg-[#F9F9F9] dark:bg-[#111111]',
                     isForexInvalid ? '!border-red-500 !ring-red-500' : ''
                   ]"
                   autocomplete="off"
                 />
               </div>

               <!-- Currency Search Results Dropdown (Teleported) -->
              <Teleport to="body">
                <div
                  v-if="showForexCurrencyResults && (filteredAllForexCurrencies.length > 0 || forexSearchQuery.length > 0)"
                  :style="forexDropdownStyle"
                  class="forex-search-dropdown bg-[#F9F9F9] dark:bg-[#111111] border-0 rounded-lg shadow-lg overflow-y-auto"
                >
                  <!-- Show All or Filtered Results -->
                  <div v-if="filteredAllForexCurrencies.length > 0" class="border-0">
                    <button
                      v-for="currency in filteredAllForexCurrencies.slice(0, 50)"
                      :key="currency.code"
                      type="button"
                      @click="selectForexCurrency(currency)"
                      class="w-full px-3 py-2 text-left hover:bg-[#F0F0F0] dark:hover:bg-[#1A1A1A] border-b border-black/10 dark:border-white/10 last:border-b-0 transition-colors"
                    >
                      <div class="flex justify-between items-center border-0">
                        <div class="flex-1 border-0">
                          <div class="font-montserrat font-semibold text-black dark:text-white text-sm border-0">{{ currency.code }}</div>
                          <div class="text-xs font-montserrat font-normal text-black/70 dark:text-white/70 truncate border-0">{{ currency.name }}</div>
                        </div>
                      </div>
                    </button>

                    <!-- Show count if many results -->
                    <div v-if="filteredAllForexCurrencies.length > 50" class="p-2 text-xs font-montserrat font-normal text-black/60 dark:text-white/60 text-center border-t border-black/10 dark:border-white/10">
                      Showing 50 of {{ filteredAllForexCurrencies.length }} currencies. Keep typing to narrow results.
                    </div>
                  </div>

                  <!-- No Results -->
                  <div v-else-if="forexSearchQuery.length > 2" class="p-3 text-center text-black/60 dark:text-white/60 text-sm font-montserrat border-0">
                    No currencies found for "{{ forexSearchQuery }}"
                  </div>

                   <!-- Loading State -->
                   <div v-else-if="forexSearchQuery.length === 0" class="p-3 text-center text-black/60 dark:text-white/60 text-sm font-montserrat border-0">
                     Type to search through 160+ supported currencies
                   </div>
                 </div>
               </Teleport>

              <p v-if="isForexInvalid" class="text-red-600 dark:text-red-400 text-xs font-montserrat font-medium mt-1.5 border-0">
                Please select a currency
              </p>
            </div>

            <!-- Selected Currency Display -->
            <div v-if="selectedForexCurrency" class="mt-3 p-3 bg-indigo-100 dark:bg-indigo-900/30 rounded-lg border-0">
              <div class="flex justify-between items-start border-0">
                <div class="flex-1 border-0">
                  <div class="font-montserrat font-semibold text-indigo-900 dark:text-indigo-300 border-0">{{ selectedForexCurrency.name }} ({{ selectedForexCurrency.code }})</div>
                  <div class="text-sm font-montserrat font-normal text-indigo-700 dark:text-indigo-400 border-0">
                    <template v-if="forexRateLoading">
                      <span class="animate-pulse">Loading rate...</span>
                    </template>
                    <template v-else-if="forexRate !== null">
                      1 {{ selectedForexCurrency.code }} = {{ getCurrencySymbol(primaryCurrency) || primaryCurrency }}{{ forexRate.toFixed(4) }}
                    </template>
                    <template v-else>
                      <span class="text-red-500 dark:text-red-400">Rate unavailable</span>
                    </template>
                  </div>
                </div>
                <button
                  type="button"
                  @click="clearSelectedForexCurrency"
                  class="text-indigo-600 dark:text-indigo-400 hover:text-indigo-800 dark:hover:text-indigo-200 text-sm font-montserrat font-medium ml-2 border-0 transition-colors"
                >
                  Change
                </button>
              </div>
            </div>
          </div>
        </div>

         <!-- Initial Balance/Quantity -->
         <div v-if="!props.nameOnly && form.accountCategory && (form.accountCategory !== 'investment' || isAssetSelected)" class="border-0">
           <label class="block text-sm font-montserrat font-medium text-black/80 dark:text-white/80 mb-2 border-0">
             {{ getBalanceLabel() }}
           </label>
          <div class="relative border-0">
            <span class="absolute left-3 top-1/2 transform -translate-y-1/2 text-black/50 dark:text-white/50 font-montserrat font-medium text-sm border-0">
              {{ getBalancePrefix() }}
            </span>
            <input
              v-model.number="form.initialBalance"
              type="number"
              :step="getBalanceStep()"
              @input="validateDecimalInput"
              @focus="($event.target as HTMLInputElement).select()"
              placeholder="0.00"
              :class="`input w-full h-10 text-sm placeholder:text-black/50 dark:placeholder:text-white/50 font-montserrat font-medium border-0 bg-[#F9F9F9] dark:bg-[#111111] ${getInputPaddingClass()} [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none`"
            />
          </div>
          <p class="text-xs font-montserrat font-normal text-black/60 dark:text-white/60 mt-1.5 border-0">
            {{ getBalanceHelpText() }}
          </p>
        </div>
          </div>
        </div>

        <!-- Fixed Footer -->
        <div class="px-8 pt-4 pb-8 space-y-3 border-0">
          <!-- Submit Buttons -->
          <div class="flex gap-3 border-0">
            <button
              type="button"
              @click="$emit('close')"
              class="flex-1 px-4 py-2.5 text-sm font-montserrat font-semibold text-black/70 dark:text-white/70 bg-[#F9F9F9] dark:bg-[#111111] rounded-lg hover:opacity-90 transition-opacity border-0"
              :disabled="loading"
            >
              Cancel
            </button>
            <button
              type="submit"
              :class="[
                'flex-1 px-4 py-2.5 text-sm font-montserrat font-semibold bg-black text-white dark:bg-white dark:text-black rounded-lg transition-opacity border-0',
                creating ? 'opacity-50' : (!isFormValid ? 'opacity-40' : 'hover:opacity-90')
              ]"
              :disabled="creating"
            >
              {{ creating 
                ? (props.accountToEdit ? 'Saving...' : 'Creating...') 
                : (props.accountToEdit ? 'Save' : 'Create Account') 
              }}
            </button>
          </div>

          <!-- Error Message -->
          <div v-if="error" class="text-red-600 dark:text-red-400 text-sm font-montserrat font-medium p-3 bg-red-50 dark:bg-red-900/20 rounded-lg border-0">
            {{ error }}
          </div>

          <!-- Success Message -->
          <div v-if="success" class="text-green-600 dark:text-green-400 text-sm font-montserrat font-medium p-3 bg-green-50 dark:bg-green-900/20 rounded-lg border-0">
            ✅ Account created!
          </div>
        </div>
      </form>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch, onMounted, onUnmounted, nextTick } from 'vue'
import { useAccounts } from '@/composables/useAccounts'
import { useDropdownPosition } from '@/composables/useDropdownPosition'
import { supabaseRequest } from '@/supabase/request'
import { StockService } from '@/services/stockService'
import { currencyService } from '@/services/currencyService'
import CryptoService from '@/services/cryptoService'
import CommodityService from '@/services/commodityService'
import type { CreateAccountInput, Account, StockSearchResult, CryptoSearchResult, CryptoCurrency, CoinGeckoCryptoResult, PreciousMetal } from '@/types'
import { ASSET_PRECISION } from '@/constants'

// Props
const props = defineProps<{
  accountToEdit?: Account | null
  nameOnly?: boolean // If true, only show name field (for quick edit on mobile)
}>()

// Emits
const emit = defineEmits<{
  close: []
  accountCreated: [account: any]
  accountUpdated: [account: any]
}>()

// Composables
const {
  currencies,
  loading,
  error: storeError,
  createAccount,
  updateAccount,
  refreshAccountFiatValue,
  getCurrencySymbol
} = useAccounts()

// Form state
interface AccountForm {
  name: string
  accountCategory: 'on_budget' | 'off_budget' | 'investment' | ''
  assetClass: 'stocks' | 'crypto' | 'commodities' | 'forex' | ''
  currencyCode: string
  assetSymbol: string
  units: string // For commodities
  initialBalance: number
}

const form = ref<AccountForm>({
  name: '',
  accountCategory: 'on_budget',
  assetClass: '',
  currencyCode: '',
  assetSymbol: '',
  units: '',
  initialBalance: 0
})

const error = ref<string | null>(null)
const success = ref(false)
const primaryCurrency = ref('USD')
const attemptedSubmit = ref(false)

const creating = ref(false)

// Input refs
const nameInputRef = ref<HTMLInputElement | null>(null)

// Scroll indicator state
const scrollContainerRef = ref<HTMLElement | null>(null)
const canScrollUp = ref(false)
const canScrollDown = ref(false)

// Handle scroll to update shadow indicators
const handleScroll = () => {
  if (!scrollContainerRef.value) return
  const el = scrollContainerRef.value
  const scrollTop = el.scrollTop
  const scrollHeight = el.scrollHeight
  const clientHeight = el.clientHeight

  // Show top shadow if scrolled down
  canScrollUp.value = scrollTop > 5
  // Show bottom shadow if there's more content below
  canScrollDown.value = scrollTop + clientHeight < scrollHeight - 5
}

// Auto-scroll focused element into view (scroll to bottom for balance field)
const handleFocusIn = (event: FocusEvent) => {
  const target = event.target as HTMLElement
  if (!target || !scrollContainerRef.value) return

  // Small delay to allow any layout changes to settle
  setTimeout(() => {
    // Check if this is a number input (balance field at bottom)
    const isBalanceInput = target.tagName === 'INPUT' && (target as HTMLInputElement).type === 'number'

    if (isBalanceInput) {
      // Scroll to the very bottom for balance field
      scrollContainerRef.value?.scrollTo({
        top: scrollContainerRef.value.scrollHeight,
        behavior: 'smooth'
      })
    } else {
      target.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    }
  }, 50)
}

// Check scroll state on mount and when content changes
const checkScrollState = () => {
  if (!scrollContainerRef.value) return
  handleScroll()
}

// Scroll to first validation error
const scrollToFirstError = () => {
  if (!scrollContainerRef.value) return

  // Small delay to allow error states to render
  setTimeout(() => {
    // Find the first element with error styling
    const errorElement = scrollContainerRef.value?.querySelector('.ring-red-500, [class*="ring-red"], [class*="border-red"]')
    if (errorElement) {
      errorElement.scrollIntoView({ behavior: 'smooth', block: 'center' })
    } else {
      // Fallback: scroll to top if no error element found
      scrollContainerRef.value?.scrollTo({ top: 0, behavior: 'smooth' })
    }
  }, 50)
}

// Helper function to find nearest focusable element in a vertical direction
const findNearestElementInDirection = (
  currentElement: HTMLElement,
  elements: HTMLElement[],
  direction: 'up' | 'down'
): HTMLElement | null => {
  const currentRect = currentElement.getBoundingClientRect()
  const currentCenterX = currentRect.left + currentRect.width / 2
  const currentCenterY = currentRect.top + currentRect.height / 2

  let nearest: HTMLElement | null = null
  let nearestDistance = Infinity

  for (const element of elements) {
    if (element === currentElement) continue

    const rect = element.getBoundingClientRect()
    const centerX = rect.left + rect.width / 2
    const centerY = rect.top + rect.height / 2

    // Check if element is in the correct vertical direction
    const isAbove = centerY < currentCenterY - 5 // 5px threshold
    const isBelow = centerY > currentCenterY + 5

    if ((direction === 'up' && !isAbove) || (direction === 'down' && !isBelow)) {
      continue
    }

    // Calculate distance (prioritize vertical distance, then horizontal)
    const verticalDistance = Math.abs(centerY - currentCenterY)
    const horizontalDistance = Math.abs(centerX - currentCenterX)
    const distance = verticalDistance * 2 + horizontalDistance

    if (distance < nearestDistance) {
      nearestDistance = distance
      nearest = element
    }
  }

  return nearest
}

// Handle arrow key navigation between fields
const handleKeyDown = (event: KeyboardEvent) => {
  if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) return
  if (!scrollContainerRef.value) return

  const currentElement = document.activeElement as HTMLElement
  if (!currentElement) return

  // Handle left/right navigation within button groups only
  if (currentElement.tagName === 'BUTTON' && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
    const parent = currentElement.parentElement
    if (!parent) return

    // Get all visible sibling buttons in the same container
    const siblingButtons = Array.from(
      parent.querySelectorAll('button:not([disabled]):not([type="submit"])')
    ).filter((el) => {
      const element = el as HTMLElement
      return element.offsetParent !== null
    }) as HTMLElement[]

    if (siblingButtons.length <= 1) return

    const currentIndex = siblingButtons.indexOf(currentElement)
    if (currentIndex === -1) return

    event.preventDefault()

    let nextIndex: number
    if (event.key === 'ArrowRight') {
      nextIndex = currentIndex + 1
      if (nextIndex >= siblingButtons.length) nextIndex = 0
    } else {
      nextIndex = currentIndex - 1
      if (nextIndex < 0) nextIndex = siblingButtons.length - 1
    }

    siblingButtons[nextIndex]?.focus()
    return
  }

  // Handle up/down navigation: spatial navigation between all focusable elements
  if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
    // Get all focusable elements (inputs, buttons, and elements with tabindex)
    const allFocusable = Array.from(
      scrollContainerRef.value.querySelectorAll(
        'input:not([disabled]):not([type="hidden"]), button:not([disabled]):not([type="submit"]), [tabindex="0"]'
      )
    ).filter((el) => {
      const element = el as HTMLElement
      return element.offsetParent !== null
    }) as HTMLElement[]

    if (allFocusable.length === 0) return

    event.preventDefault()

    // Use spatial navigation to find nearest element above/below
    const nearestElement = findNearestElementInDirection(
      currentElement,
      allFocusable,
      event.key === 'ArrowUp' ? 'up' : 'down'
    )

    if (nearestElement) {
      nearestElement.focus()
    } else {
      // If no element found above/below, wrap around
      if (event.key === 'ArrowDown') {
        allFocusable[0]?.focus()
      } else {
        allFocusable[allFocusable.length - 1]?.focus()
      }
    }
  }
}

// ResizeObserver to detect content size changes
let resizeObserver: ResizeObserver | null = null

// Track mousedown on backdrop to prevent closing when dragging from inside modal
const mouseDownOnBackdrop = ref(false)

// Stock search state
const stockSearchQuery = ref('')
const stockSearchResults = ref<StockSearchResult[]>([])
const stockSearchLoading = ref(false)
const showStockResults = ref(false)
const selectedStock = ref<StockSearchResult | null>(null)
const stockInputRef = ref<HTMLInputElement | null>(null)
const stockPrice = ref<number | null>(null)
const stockPriceCurrency = ref<string | null>(null)
const stockPriceLoading = ref(false)
let searchTimeout: NodeJS.Timeout | null = null

// Popular stocks - explicitly typed for template type checking
type PopularStock = { symbol: string; name: string }
const popularStocksData: PopularStock[] = [
  { symbol: 'AAPL', name: 'Apple Inc.' },
  { symbol: 'MSFT', name: 'Microsoft Corporation' },
  { symbol: 'GOOGL', name: 'Alphabet Inc.' },
  { symbol: 'AMZN', name: 'Amazon.com Inc.' },
  { symbol: 'NVDA', name: 'NVIDIA Corporation' },
  { symbol: 'TSLA', name: 'Tesla Inc.' },
  { symbol: 'META', name: 'Meta Platforms Inc.' },
  { symbol: 'SPY', name: 'SPDR S&P 500 ETF' }
]
const popularStocks = computed<PopularStock[]>(() => popularStocksData)

// Crypto search state
const cryptoSearchQuery = ref('')
const cryptoSearchResults = ref<CryptoSearchResult[]>([])
const cryptoSearchLoading = ref(false)
const showCryptoResults = ref(false)
const selectedCrypto = ref<CryptoSearchResult | null>(null)
const cryptoInputRef = ref<HTMLInputElement | null>(null)
let cryptoSearchTimeout: NodeJS.Timeout | null = null

// Forex search state
const forexSearchQuery = ref('')
const showForexCurrencyResults = ref(false)
const selectedForexCurrency = ref<{code: string, name: string} | null>(null)
const forexInputRef = ref<HTMLInputElement | null>(null)
const allSupportedCurrencies = ref<Array<{code: string, name: string}>>([])
const popularCurrencies = ref<Array<{code: string, name: string}>>([])

// New crypto search state (CoinGecko)
const showCryptoSearchResults = ref(false)
const selectedCryptoCurrency = ref<CryptoCurrency | CoinGeckoCryptoResult | null>(null)
const popularCryptos = ref<CryptoCurrency[]>([])
const filteredCryptos = ref<CoinGeckoCryptoResult[]>([])
const cryptoPrice = ref<number | null>(null)
const cryptoPriceLoading = ref(false)

// Commodity state (Gold-API.com)
const selectedPreciousMetal = ref<PreciousMetal | null>(null)
const popularMetals = ref<PreciousMetal[]>([])
const commodityLoading = ref(false)

// Converted price per gram in primary currency
const convertedPricePerGram = ref<number | null>(null)
const convertedPriceLoading = ref(false)

// Forex price state
const forexRate = ref<number | null>(null)
const forexRateLoading = ref(false)

watch(
  [selectedPreciousMetal, primaryCurrency],
  async () => {
    if (selectedPreciousMetal.value) {
      convertedPriceLoading.value = true
      try {
        convertedPricePerGram.value = await currencyService.convertCurrency(
          selectedPreciousMetal.value.price_per_gram,
          'USD',
          primaryCurrency.value
        )
      } catch (e) {
        convertedPricePerGram.value = null
      } finally {
        convertedPriceLoading.value = false
      }
    } else {
      convertedPricePerGram.value = null
    }
  },
  { immediate: true }
)

// Fetch stock price when selected and convert to primary currency
watch(
  [selectedStock, primaryCurrency],
  async () => {
    if (selectedStock.value) {
      stockPriceLoading.value = true
      try {
        // Fetch fresh quote from Yahoo Finance via our StockService
        const quote = await StockService.getQuote(selectedStock.value.symbol)
        let nativePrice: number | null = null
        let nativeCurrency = 'USD'
        
        if (quote && quote.regularMarketPrice) {
          nativePrice = quote.regularMarketPrice
          nativeCurrency = quote.currency || 'USD'
        } else {
          // Fallback to the price from search results
          nativePrice = selectedStock.value.regularMarketPrice || null
          nativeCurrency = selectedStock.value.currency || 'USD'
        }
        
        // Convert to primary currency if needed
        if (nativePrice !== null) {
          if (nativeCurrency === primaryCurrency.value) {
            // No conversion needed
            stockPrice.value = nativePrice
            stockPriceCurrency.value = primaryCurrency.value
          } else {
            // Convert from native currency to primary currency
            const convertedPrice = await currencyService.convertCurrency(
              nativePrice,
              nativeCurrency,
              primaryCurrency.value
            )
            stockPrice.value = convertedPrice
            stockPriceCurrency.value = primaryCurrency.value
          }
        } else {
          stockPrice.value = null
          stockPriceCurrency.value = null
        }
      } catch (e) {
        console.warn('Failed to fetch stock price:', e)
        stockPrice.value = null
        stockPriceCurrency.value = null
      } finally {
        stockPriceLoading.value = false
      }
    } else {
      stockPrice.value = null
      stockPriceCurrency.value = null
    }
  },
  { immediate: true }
)

// Fetch crypto price when selected
watch(
  [selectedCryptoCurrency, primaryCurrency],
  async () => {
    if (selectedCryptoCurrency.value) {
      cryptoPriceLoading.value = true
      try {
        // Use CryptoService proxy instead of direct CoinGecko fetch
        const priceData = await CryptoService.getCryptoPrice(selectedCryptoCurrency.value.id)
        if (priceData?.current_price) {
          // CryptoService returns USD price, convert to primary currency if needed
          if (primaryCurrency.value.toUpperCase() === 'USD') {
            cryptoPrice.value = priceData.current_price
          } else {
            // Convert from USD to primary currency
            cryptoPrice.value = await currencyService.convertCurrency(
              priceData.current_price,
              'USD',
              primaryCurrency.value
            )
          }
        } else {
          cryptoPrice.value = null
        }
      } catch (e) {
        console.warn('Failed to fetch crypto price:', e)
        cryptoPrice.value = null
      } finally {
        cryptoPriceLoading.value = false
      }
    } else {
      cryptoPrice.value = null
    }
  },
  { immediate: true }
)

// Fetch forex rate when selected
watch(
  [selectedForexCurrency, primaryCurrency],
  async () => {
    if (selectedForexCurrency.value) {
      forexRateLoading.value = true
      try {
        // Get exchange rate: 1 unit of foreign currency = X units of primary currency
        forexRate.value = await currencyService.convertCurrency(
          1,
          selectedForexCurrency.value.code,
          primaryCurrency.value
        )
      } catch (e) {
        console.warn('Failed to fetch forex rate:', e)
        forexRate.value = null
      } finally {
        forexRateLoading.value = false
      }
    } else {
      forexRate.value = null
    }
  },
  { immediate: true }
)

// Use improved dropdown positioning for stock search
const { dropdownStyle: stockDropdownStyle, updatePosition: updateStockPosition } = useDropdownPosition({
  triggerRef: stockInputRef,
  isOpen: showStockResults
})

// Use improved dropdown positioning for crypto search
const { dropdownStyle: cryptoDropdownStyle, updatePosition: updateCryptoPosition } = useDropdownPosition({
  triggerRef: cryptoInputRef,
  isOpen: showCryptoSearchResults
})

// Use improved dropdown positioning for forex search
const { dropdownStyle: forexDropdownStyle, updatePosition: updateForexPosition } = useDropdownPosition({
  triggerRef: forexInputRef,
  isOpen: showForexCurrencyResults
})

// Update dropdown positions when they open
watch(showStockResults, (show) => {
  if (show) {
    // Double nextTick to ensure DOM is fully rendered
    nextTick(() => {
      nextTick(updateStockPosition)
    })
  }
})

watch(showCryptoSearchResults, (show) => {
  if (show) {
    // Double nextTick to ensure DOM is fully rendered
    nextTick(() => {
      nextTick(updateCryptoPosition)
    })
  }
})

watch(showForexCurrencyResults, (show) => {
  if (show) {
    // Double nextTick to ensure DOM is fully rendered
    nextTick(() => {
      nextTick(updateForexPosition)
    })
  }
})

// Load currencies on component mount
const loadCurrencies = async () => {
  try {
    // Load all supported currencies and popular currencies
    const [supported, popular] = await Promise.all([
      currencyService.getSupportedCurrencies(),
      Promise.resolve(currencyService.getPopularCurrencies())
    ])
    allSupportedCurrencies.value = supported
    popularCurrencies.value = popular
  } catch (error) {
    console.error('Error loading currencies:', error)
  }
}

// Get user's primary currency
const loadPrimaryCurrency = async () => {
  try {
    const { data } = await supabaseRequest<{ user: any }>(
      client => client.auth.getUser(),
      { context: 'accountModal.loadPrimaryCurrency.getUser', suppressAuthHandling: true, returnResponse: true }
    )
    const user = data?.user
    if (!user) return

    const currencyData = await supabaseRequest<{ primary_currency: string }>(
      client => client
        .from('users')
        .select('primary_currency')
        .eq('id', user.id)
        .single(),
      { context: 'accountModal.loadPrimaryCurrency', retries: 1 }
    )

    primaryCurrency.value = currencyData?.primary_currency || 'USD'
  } catch (err) {
    console.error('Error loading primary currency:', err)
  }
}

// Computed properties
const isNameInvalid = computed(() => {
  return attemptedSubmit.value && !form.value.name.trim()
})

const accountNamePlaceholder = computed(() => {
  if (form.value.accountCategory === 'on_budget') {
    return 'Checking Account, PayPal, Revolut, N26, ...'
  } else if (form.value.accountCategory === 'off_budget') {
    return 'Savings Account, Debt...'
  } else if (form.value.accountCategory === 'investment') {
    return 'Stock Position, Bitcoin Wallet, Foreign Currency...'
  }
  return 'e.g., Chase Checking, Bitcoin Wallet'
})

const isAssetClassInvalid = computed(() => {
  return attemptedSubmit.value && form.value.accountCategory === 'investment' && !form.value.assetClass
})

const isStockInvalid = computed(() => {
  return attemptedSubmit.value && form.value.assetClass === 'stocks' && !selectedStock.value
})

const isCryptoInvalid = computed(() => {
  return attemptedSubmit.value && form.value.assetClass === 'crypto' && !selectedCryptoCurrency.value
})

const isForexInvalid = computed(() => {
  return attemptedSubmit.value && form.value.assetClass === 'forex' && !selectedForexCurrency.value
})

const isCommodityInvalid = computed(() => {
  return attemptedSubmit.value && form.value.assetClass === 'commodities' && !selectedPreciousMetal.value
})

const isAssetSelected = computed(() => {
  if (form.value.accountCategory !== 'investment') return false
  
  switch (form.value.assetClass) {
    case 'stocks':
      return !!selectedStock.value
    case 'crypto':
      return !!selectedCryptoCurrency.value
    case 'commodities':
      return !!selectedPreciousMetal.value
    case 'forex':
      return !!selectedForexCurrency.value
    default:
      return false
  }
})

// Helper functions for template type checking
const isStockSelected = (symbol: string) => {
  return selectedStock.value?.symbol === symbol
}

const isCryptoSelected = (symbol: string) => {
  return selectedCryptoCurrency.value?.symbol === symbol
}

const isForexSelected = (code: string) => {
  return selectedForexCurrency.value?.code === code
}

const isFormValid = computed(() => {
  // In name-only mode, only validate the name
  if (props.nameOnly) {
    return !!form.value.name.trim()
  }
  
  if (!form.value.name.trim() || !form.value.accountCategory) return false
  
  if (form.value.accountCategory === 'investment') {
    if (!form.value.assetClass) return false
    
    switch (form.value.assetClass) {
      case 'stocks':
        return !!selectedStock.value && !!form.value.assetSymbol
      case 'crypto':
        return !!selectedCryptoCurrency.value && !!form.value.currencyCode
      case 'forex':
        return !!selectedForexCurrency.value && !!form.value.currencyCode
      case 'commodities':
        return !!selectedPreciousMetal.value
      default:
        return false
    }
  }
  
  return true
})

// @ts-expect-error unused
const availableForexCurrencies = computed(() => {
  // Filter out the user's primary currency and only show fiat currencies (decimal_places <= 2)
  return currencies.value.filter(currency =>
    currency.code !== primaryCurrency.value &&
    currency.decimal_places <= 2
  )
})

// Enhanced forex currencies computed properties
const popularForexCurrencies = computed<Array<{code: string, name: string}>>(() => {
  // Filter popular currencies to exclude user's primary currency
  return popularCurrencies.value.filter(currency => 
    currency.code !== primaryCurrency.value
  )
})

const filteredAllForexCurrencies = computed(() => {
  const query = forexSearchQuery.value.toLowerCase().trim()
  
  // If no search query, return empty (user needs to type to search)
  if (!query) {
    return []
  }
  
  // Filter all supported currencies by query, excluding user's primary currency
  return allSupportedCurrencies.value.filter(currency => 
    currency.code !== primaryCurrency.value &&
    (currency.code.toLowerCase().includes(query) ||
     currency.name.toLowerCase().includes(query))
  )
})

// Methods
const selectAccountCategory = (category: 'on_budget' | 'off_budget' | 'investment') => {
  form.value.accountCategory = category
  form.value.assetClass = ''
  form.value.currencyCode = ''
  form.value.assetSymbol = ''
  form.value.units = ''
  error.value = null
}

const selectAssetClass = (assetClass: 'stocks' | 'crypto' | 'commodities' | 'forex') => {
  form.value.assetClass = assetClass
  
  // Clear previous selections
  clearSelectedStock()
  clearSelectedCryptoCurrency()
  clearSelectedPreciousMetal()
  clearSelectedForexCurrency()
  form.value.currencyCode = ''
  form.value.assetSymbol = ''
  form.value.units = ''
  error.value = null
}

const getBalanceLabel = () => {
  if (form.value.accountCategory === 'investment') {
    switch (form.value.assetClass) {
      case 'stocks': return 'Number of Shares'
      case 'crypto': return 'Amount'
      case 'commodities': return 'Quantity'
      case 'forex': return 'Amount'
      default: return 'Initial Balance'
    }
  }
  return 'Initial Balance'
}

const getBalancePrefix = () => {
  if (form.value.accountCategory === 'investment') {
    switch (form.value.assetClass) {
      case 'stocks': return '#'
      case 'crypto': return getCurrencySymbol(form.value.currencyCode) || '₿'
      case 'commodities': return 'g'
      case 'forex': return getCurrencySymbol(form.value.currencyCode) || '$'
      default: return '#'
    }
  }
  return getCurrencySymbol(primaryCurrency.value)
}

const getBalanceStep = () => {
  if (form.value.accountCategory === 'investment') {
    switch (form.value.assetClass) {
      case 'stocks': return ASSET_PRECISION.HIGH_PRECISION      // 8 decimals for fractional shares
      case 'crypto': return ASSET_PRECISION.HIGH_PRECISION      // 8 decimals (satoshi precision)
      case 'commodities': return ASSET_PRECISION.HIGH_PRECISION // 8 decimals for precise weights
      case 'forex': return ASSET_PRECISION.STANDARD_PRECISION             // 2 decimals for foreign currency
      default: return ASSET_PRECISION.STANDARD_PRECISION
    }
  }
  return ASSET_PRECISION.STANDARD_PRECISION
}

// Get maximum allowed decimal places for current asset type
const getMaxDecimals = () => {
  if (form.value.accountCategory === 'investment') {
    switch (form.value.assetClass) {
      case 'stocks':
      case 'crypto':
      case 'commodities':
        return 8  // Allow up to 8 decimals
      case 'forex':
        return 2  // Allow up to 2 decimals
      default:
        return 2
    }
  }
  return 2  // Regular accounts: 2 decimals
}

// Validate and limit decimal places during input
const validateDecimalInput = (event: Event) => {
  const input = event.target as HTMLInputElement
  const value = input.value

  if (!value || value === '' || value === '-') return

  const maxDecimals = getMaxDecimals()

  // Check if value has decimal point
  if (value.includes('.')) {
    const parts = value.split('.')
    const decimalPart = parts[1]

    // If decimal part exceeds max decimals, truncate it
    if (decimalPart && decimalPart.length > maxDecimals) {
      const truncated = parts[0] + '.' + decimalPart.substring(0, maxDecimals)
      input.value = truncated
      // Update the form value with the truncated number
      form.value.initialBalance = parseFloat(truncated)
    }
  }
}

// Watch for asset class changes and truncate balance if needed
watch(() => form.value.assetClass, () => {
  if (form.value.initialBalance) {
    const maxDecimals = getMaxDecimals()
    const valueStr = form.value.initialBalance.toString()
    if (valueStr.includes('.')) {
      const parts = valueStr.split('.')
      if (parts[1] && parts[1].length > maxDecimals) {
        const truncated = parts[0] + '.' + parts[1].substring(0, maxDecimals)
        form.value.initialBalance = parseFloat(truncated)
      }
    }
  }
})

// Clear attempted submit flag when user starts typing in name field
watch(() => form.value.name, () => {
  if (attemptedSubmit.value && form.value.name.trim()) {
    attemptedSubmit.value = false
  }
})

watch(() => form.value.assetClass, () => {
  if (attemptedSubmit.value && form.value.assetClass) {
    attemptedSubmit.value = false
  }
})

watch(selectedStock, () => {
  if (attemptedSubmit.value && selectedStock.value) {
    attemptedSubmit.value = false
  }
})

watch(selectedCryptoCurrency, () => {
  if (attemptedSubmit.value && selectedCryptoCurrency.value) {
    attemptedSubmit.value = false
  }
})

watch(selectedForexCurrency, () => {
  if (attemptedSubmit.value && selectedForexCurrency.value) {
    attemptedSubmit.value = false
  }
})

watch(selectedPreciousMetal, () => {
  if (attemptedSubmit.value && selectedPreciousMetal.value) {
    attemptedSubmit.value = false
  }
})

const getInputPaddingClass = () => {
  const prefix = getBalancePrefix()
  const prefixLength = prefix.length
  
  if (prefixLength <= 1) {
    return 'pl-8'  // 32px for single characters like $, €, #, g
  } else if (prefixLength <= 3) {
    return 'pl-12' // 48px for 2-3 characters like BTC, EUR, GBP
  } else {
    return 'pl-16' // 64px for 4+ characters (rare but safe)
  }
}

const getBalanceHelpText = () => {
  // Show live fiat value preview for investment accounts when quantity is entered
  if (form.value.accountCategory === 'investment' && form.value.initialBalance > 0) {
    const quantity = form.value.initialBalance
    let fiatValue: number | null = null

    switch (form.value.assetClass) {
      case 'stocks':
        if (stockPrice.value !== null && !stockPriceLoading.value) {
          fiatValue = quantity * stockPrice.value
        }
        break
      case 'crypto':
        if (cryptoPrice.value !== null && !cryptoPriceLoading.value) {
          fiatValue = quantity * cryptoPrice.value
        }
        break
      case 'commodities':
        if (convertedPricePerGram.value !== null && !convertedPriceLoading.value) {
          fiatValue = quantity * convertedPricePerGram.value
        }
        break
      case 'forex':
        if (forexRate.value !== null && !forexRateLoading.value) {
          fiatValue = quantity * forexRate.value
        }
        break
    }

    if (fiatValue !== null) {
      const symbol = getCurrencySymbol(primaryCurrency.value) || primaryCurrency.value
      const formatted = fiatValue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
      return `≈ ${symbol}${formatted}`
    }
  }

  return 'Enter your current account balance, or leave 0.'
}

const resetForm = () => {
  form.value = {
    name: '',
    accountCategory: 'on_budget',
    assetClass: '',
    currencyCode: '',
    assetSymbol: '',
    units: '',
    initialBalance: 0
  }
  error.value = null
  success.value = false
  attemptedSubmit.value = false

  // Reset stock search state
  stockSearchQuery.value = ''
  stockSearchResults.value = []
  stockSearchLoading.value = false
  showStockResults.value = false
  selectedStock.value = null
  stockPrice.value = null
  stockPriceCurrency.value = null
  stockPriceLoading.value = false
  if (searchTimeout) {
    clearTimeout(searchTimeout)
    searchTimeout = null
  }

  // Reset crypto search state
  cryptoSearchQuery.value = ''
  cryptoSearchResults.value = []
  cryptoSearchLoading.value = false
  showCryptoResults.value = false
  selectedCrypto.value = null
  if (cryptoSearchTimeout) {
    clearTimeout(cryptoSearchTimeout)
    cryptoSearchTimeout = null
  }

  // Reset new crypto state
  showCryptoSearchResults.value = false
  selectedCryptoCurrency.value = null
  filteredCryptos.value = []
  cryptoPrice.value = null
  cryptoPriceLoading.value = false

  // Reset commodity state
  selectedPreciousMetal.value = null
  commodityLoading.value = false
  convertedPricePerGram.value = null
  convertedPriceLoading.value = false

  // Reset forex search state
  forexSearchQuery.value = ''
  showForexCurrencyResults.value = false
  selectedForexCurrency.value = null
  forexRate.value = null
  forexRateLoading.value = false
}

// Stock search methods
const handleStockSearch = () => {
  const query = stockSearchQuery.value.trim()
  
  if (query.length < 2) {
    stockSearchResults.value = []
    showStockResults.value = false
    return
  }
  
  // Clear existing timeout
  if (searchTimeout) {
    clearTimeout(searchTimeout)
  }
  
  // Debounce search
  searchTimeout = setTimeout(async () => {
    stockSearchLoading.value = true
    try {
      const results = await StockService.searchSecurities(query)
      stockSearchResults.value = results
      showStockResults.value = true
    } catch (error) {
      console.error('Stock search error:', error)
      stockSearchResults.value = []
    } finally {
      stockSearchLoading.value = false
    }
  }, 300)
}

const selectStock = (stock: StockSearchResult) => {
  selectedStock.value = stock
  form.value.assetSymbol = stock.symbol
  stockSearchQuery.value = `${stock.symbol} - ${stock.name}`
  showStockResults.value = false
  error.value = null
}

const selectPopularStock = async (symbol: string) => {
  stockSearchLoading.value = true
  try {
    // Fetch the stock details
    const results = await StockService.searchSecurities(symbol)
    if (results && results.length > 0) {
      selectStock(results[0])
    }
  } catch (error) {
    console.error('Error fetching popular stock:', error)
  } finally {
    stockSearchLoading.value = false
  }
}

const clearSelectedStock = () => {
  selectedStock.value = null
  form.value.assetSymbol = ''
  stockSearchQuery.value = ''
  showStockResults.value = false
  stockPrice.value = null
  stockPriceCurrency.value = null
}

const handleStockFocus = () => {
  // Only auto-show dropdown if search query is empty
  if (!stockSearchQuery.value.trim()) {
    showStockResults.value = false
  }
}

const handleStockKeydown = (event: KeyboardEvent) => {
  if (event.key === 'Enter' && !showStockResults.value) {
    event.preventDefault()
    event.stopPropagation()
    if (stockSearchQuery.value.trim()) {
      showStockResults.value = true
    }
  } else if (event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    showStockResults.value = false
  }
}

// Crypto search methods (CoinGecko)
const handleCryptoSearch = async () => {
  const query = cryptoSearchQuery.value.trim()
  
  if (query.length < 2) {
    filteredCryptos.value = []
    showCryptoSearchResults.value = false
    return
  }
  
  // Clear existing timeout
  if (cryptoSearchTimeout) {
    clearTimeout(cryptoSearchTimeout)
  }
  
  // Debounce search
  cryptoSearchTimeout = setTimeout(async () => {
    cryptoSearchLoading.value = true
    try {
      const results = await CryptoService.searchCryptocurrencies(query)
      filteredCryptos.value = results
      showCryptoSearchResults.value = true
    } catch (error) {
      console.error('Crypto search error:', error)
      filteredCryptos.value = []
    } finally {
      cryptoSearchLoading.value = false
    }
  }, 300)
}

// New CoinGecko crypto methods
const loadCryptoData = async () => {
  try {
    const popular = await CryptoService.getPopularCryptocurrencies()
    popularCryptos.value = popular
  } catch (error) {
    console.error('Error loading crypto data:', error)
  }
}

// Commodity methods (Gold-API.com)
const loadCommodityData = async () => {
  try {
    commodityLoading.value = true
    const metals = await CommodityService.getPopularMetals()
    if (Array.isArray(metals) && metals.length > 0) {
      popularMetals.value = metals
    } else {
      // Static metadata fallback: names/symbols only, prices set to 0 (no fake pricing)
      popularMetals.value = [
        { id: 'gold', symbol: 'XAU', name: 'Gold', price_per_oz: 0, price_per_gram: 0 },
        { id: 'silver', symbol: 'XAG', name: 'Silver', price_per_oz: 0, price_per_gram: 0 },
        { id: 'palladium', symbol: 'XPD', name: 'Palladium', price_per_oz: 0, price_per_gram: 0 },
        { id: 'copper', symbol: 'HG', name: 'Copper', price_per_oz: 0, price_per_gram: 0 }
      ]
    }
  } catch (error) {
    console.error('Error loading commodity data:', error)
    // Fallback metadata if service throws
    popularMetals.value = [
      { id: 'gold', symbol: 'XAU', name: 'Gold', price_per_oz: 0, price_per_gram: 0 },
      { id: 'silver', symbol: 'XAG', name: 'Silver', price_per_oz: 0, price_per_gram: 0 },
      { id: 'palladium', symbol: 'XPD', name: 'Palladium', price_per_oz: 0, price_per_gram: 0 },
      { id: 'copper', symbol: 'HG', name: 'Copper', price_per_oz: 0, price_per_gram: 0 }
    ]
  } finally {
    commodityLoading.value = false
  }
}

const selectCryptoCurrency = (crypto: CryptoCurrency | CoinGeckoCryptoResult) => {
  selectedCryptoCurrency.value = crypto
  form.value.currencyCode = crypto.symbol // Store symbol in currency_code
  cryptoSearchQuery.value = `${crypto.symbol} - ${crypto.name}`
  showCryptoSearchResults.value = false
  error.value = null
}

const clearSelectedCryptoCurrency = () => {
  selectedCryptoCurrency.value = null
  form.value.currencyCode = ''
  cryptoSearchQuery.value = ''
  showCryptoSearchResults.value = false
  cryptoPrice.value = null
}

const handleCryptoFocus = () => {
  // Only auto-show dropdown if search query is empty
  if (!cryptoSearchQuery.value.trim()) {
    showCryptoSearchResults.value = false
  }
}

const handleCryptoKeydown = (event: KeyboardEvent) => {
  if (event.key === 'Enter' && !showCryptoSearchResults.value) {
    event.preventDefault()
    event.stopPropagation()
    if (cryptoSearchQuery.value.trim()) {
      showCryptoSearchResults.value = true
    }
  } else if (event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    showCryptoSearchResults.value = false
  }
}

const selectPreciousMetal = (metal: PreciousMetal) => {
  selectedPreciousMetal.value = metal
  form.value.assetSymbol = metal.id // Store metal ID in asset_symbol
  form.value.currencyCode = metal.symbol // Store metal symbol in currency_code for display
  error.value = null
}

const clearSelectedPreciousMetal = () => {
  selectedPreciousMetal.value = null
  form.value.assetSymbol = ''
  form.value.currencyCode = ''
}

// Forex currency search methods
const handleForexCurrencySearch = () => {
  // Simply trigger reactive filtering - no debouncing needed since it's client-side
  showForexCurrencyResults.value = true
}

const handleForexFocus = () => {
  // Only auto-show dropdown if search query is empty
  if (!forexSearchQuery.value.trim()) {
    showForexCurrencyResults.value = false
  }
}

const handleForexKeydown = (event: KeyboardEvent) => {
  if (event.key === 'Enter' && !showForexCurrencyResults.value) {
    event.preventDefault()
    event.stopPropagation()
    if (forexSearchQuery.value.trim()) {
      showForexCurrencyResults.value = true
    }
  } else if (event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    showForexCurrencyResults.value = false
  }
}

const selectForexCurrency = (currency: {code: string, name: string}) => {
  selectedForexCurrency.value = currency
  form.value.currencyCode = currency.code
  forexSearchQuery.value = `${currency.code} - ${currency.name}`
  showForexCurrencyResults.value = false
  error.value = null
}

const clearSelectedForexCurrency = () => {
  selectedForexCurrency.value = null
  form.value.currencyCode = ''
  forexSearchQuery.value = ''
  showForexCurrencyResults.value = false
  forexRate.value = null
}

const formatPrice = (price: number, currency?: string) => {
  if (!currency || currency === 'USD') {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD'
    }).format(price)
  }
  
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: currency
    }).format(price)
  } catch {
    return `${currency} ${price.toFixed(2)}`
  }
}

const handleSubmit = async () => {
  attemptedSubmit.value = true

  if (!isFormValid.value) {
    scrollToFirstError()
    return
  }

  creating.value = true
  try {
    error.value = null
    success.value = false

    // If editing, update the account
    if (props.accountToEdit) {
      // In name-only mode, only update the name
      if (props.nameOnly) {
        const updates: Partial<Account> = {
          name: form.value.name
        }
        const result = await updateAccount(props.accountToEdit.id, updates)
        
        if (result?.error) {
          error.value = result.error
          return
        }
        
        emit('accountUpdated', result)
        emit('close')
        return
      }
      
      const updates: Partial<Account> = {
        name: form.value.name,
        current_balance: form.value.initialBalance
      }

      // Update currency_code and asset_symbol if they changed
      let currencyCode = primaryCurrency.value
      let assetSymbol = ''

      if (form.value.accountCategory === 'investment') {
        if (form.value.assetClass === 'stocks') {
          assetSymbol = form.value.assetSymbol
        } else if (form.value.assetClass === 'crypto' && selectedCryptoCurrency.value) {
          assetSymbol = selectedCryptoCurrency.value.id
          currencyCode = form.value.currencyCode
        } else if (form.value.assetClass === 'forex') {
          assetSymbol = ''
          currencyCode = form.value.currencyCode
        } else if (form.value.assetClass === 'commodities' && selectedPreciousMetal.value) {
          assetSymbol = selectedPreciousMetal.value.id
          currencyCode = selectedPreciousMetal.value.symbol
        }
      }

      if (currencyCode) updates.currency_code = currencyCode
      if (assetSymbol !== undefined) updates.asset_symbol = assetSymbol || undefined

      const result = await updateAccount(props.accountToEdit.id, updates)
      
      if (result?.error) {
        error.value = result.error
        return
      }

      // Update starting balance transaction if balance changed
      if (form.value.initialBalance !== props.accountToEdit.current_balance) {
        const { useAuthStore } = await import('@/stores/auth')
        const auth = useAuthStore()
        
        if (auth.user) {
          const transactions = await supabaseRequest<any[]>(
            client => client
              .from('transactions')
              .select('id, amount_encrypted, fiat_amount_encrypted, payee_encrypted, asset_quantity_encrypted')
              .eq('user_id', auth.user!.id)
              .eq('from_account_id', props.accountToEdit!.id)
              .eq('payee', 'Starting Balance')
              .limit(1),
            { context: 'accountModal.updateStartingBalanceTx', retries: 1 }
          )

          if (transactions && transactions.length > 0) {
            const startingTx = transactions[0]
            const category = props.accountToEdit.account_type?.category
            const isInvestment = ['stocks', 'crypto', 'commodities', 'forex'].includes(category || '')

            if (isInvestment) {
              // For investments, refresh fiat value first
              const updatedAccount = { ...props.accountToEdit, current_balance: form.value.initialBalance }
              await refreshAccountFiatValue(updatedAccount)
              
              // Reload to get updated fiat value
              const refreshed = await supabaseRequest<Account>(
                client => client
                  .from('accounts')
                  .select('id, user_id, account_type_id, name_encrypted, current_balance_encrypted, current_balance_fiat_encrypted, currency_code, asset_symbol, is_active, created_at, updated_at')
                  .eq('id', props.accountToEdit!.id)
                  .single(),
                { context: 'accountModal.reloadAccount', retries: 1 }
              )

              if (refreshed) {
                await supabaseRequest(
                  client => client
                    .from('transactions')
                    .update({
                      asset_quantity: Math.abs(form.value.initialBalance),
                      fiat_amount: refreshed.current_balance_fiat || 0,
                      asset_price: refreshed.current_balance > 0 
                        ? (refreshed.current_balance_fiat || 0) / refreshed.current_balance 
                        : null
                    })
                    .eq('id', startingTx.id),
                  { context: 'accountModal.updateStartingBalanceTx', retries: 1 }
                )
              }
            } else {
              // For on-budget/off-budget
              if (props.accountToEdit) {
                await supabaseRequest(
                  client => client
                    .from('accounts')
                    .update({ current_balance_fiat: form.value.initialBalance })
                    .eq('id', props.accountToEdit!.id),
                  { context: 'accountModal.updateAccountBalanceFiat', retries: 1 }
                )

                await supabaseRequest(
                  client => client
                    .from('transactions')
                    .update({
                      fiat_amount: form.value.initialBalance,
                      amount: 0
                    })
                    .eq('id', startingTx.id),
                  { context: 'accountModal.updateStartingBalanceTx', retries: 1 }
                )
              }
            }
          }
        }
      }

      // Success!
      success.value = true
      
      // Emit the updated account
      if (props.accountToEdit) {
        const updatedAccount = await supabaseRequest<Account>(
          client => client
            .from('accounts')
            .select(`
              *,
              account_type:account_types(*)
            `)
            .eq('id', props.accountToEdit!.id)
            .single(),
          { context: 'accountModal.getUpdatedAccount', retries: 1 }
        )

        if (updatedAccount) {
          emit('accountUpdated', updatedAccount)
        }
      }
      
      // Close modal after brief success message
      setTimeout(() => {
        resetForm()
        emit('close')
      }, 800)

      return
    }

    // Otherwise, create new account
    // Map form data to CreateAccountInput
    let accountTypeId = ''
    let currencyCode = primaryCurrency.value
    let assetSymbol = ''
    let assetName = ''

    if (form.value.accountCategory === 'on_budget') {
      accountTypeId = 'on_budget'
    } else if (form.value.accountCategory === 'off_budget') {
      accountTypeId = 'off_budget'
    } else if (form.value.accountCategory === 'investment') {
      accountTypeId = form.value.assetClass

      // Set asset symbol based on asset class
      if (form.value.assetClass === 'stocks') {
        assetSymbol = form.value.assetSymbol
        assetName = selectedStock.value?.name || ''
      } else if (form.value.assetClass === 'crypto' && selectedCryptoCurrency.value) {
        // For crypto: store CoinGecko ID in asset_symbol, symbol in currency_code
        assetSymbol = selectedCryptoCurrency.value.id  // CoinGecko ID (bitcoin, ethereum)
        currencyCode = form.value.currencyCode // Crypto symbol (BTC, ETH)
      } else if (form.value.assetClass === 'forex') {
        // For forex accounts, no asset_symbol needed, just the foreign currency code
        assetSymbol = ''  // Empty string for forex accounts
        currencyCode = form.value.currencyCode // The selected foreign currency
      } else if (form.value.assetClass === 'commodities' && selectedPreciousMetal.value) {
        // For commodities: store metal ID in asset_symbol, symbol in currency_code
        assetSymbol = selectedPreciousMetal.value.id  // Metal ID (gold, silver, etc.)
        currencyCode = selectedPreciousMetal.value.symbol // Metal symbol (XAU, XAG, etc.)
      }
    }

    const accountInput: CreateAccountInput = {
      name: form.value.name,
      account_type_id: accountTypeId,
      currency_code: currencyCode,
      asset_symbol: assetSymbol || undefined,
      asset_name: assetName || undefined,
      initial_balance: form.value.initialBalance
    }

    const result = await createAccount(accountInput)

    if (!result || result.error) {
      error.value = result?.error ?? 'Failed to create account'
      return
    }

    // Success!
    success.value = true

    // Close modal after brief success message
    // Emit accountCreated after delay to ensure balance is updated
    setTimeout(() => {
      if (result?.data) {
        emit('accountCreated', result.data)
      }
      resetForm()
      emit('close')
    }, 800)

  } catch (err) {
    error.value = err instanceof Error ? err.message : (props.accountToEdit ? 'Failed to update account' : 'Failed to create account')
    console.error(`Error ${props.accountToEdit ? 'updating' : 'creating'} account:`, err)
  } finally {
    creating.value = false
  }
}

// Watch for store errors
watch(storeError, (newError) => {
  if (newError) {
    error.value = newError
  }
})

// Backdrop click handlers - only close if both mousedown and mouseup are on backdrop
// This prevents closing when user drags from inside modal to outside (e.g., text selection)
const handleBackdropMouseDown = () => {
  mouseDownOnBackdrop.value = true
}

const handleBackdropMouseUp = () => {
  if (mouseDownOnBackdrop.value) {
    emit('close')
  }
  mouseDownOnBackdrop.value = false
}

// Click outside handler to close search dropdowns (support teleported dropdowns)
const handleClickOutside = (event: Event) => {
  const target = event.target as HTMLElement

  const inStockSearch =
    target.closest('.stock-search-container') || target.closest('.stock-search-dropdown')
  if (!inStockSearch) {
    showStockResults.value = false
  }

  const inCryptoSearch =
    target.closest('.crypto-search-container') || target.closest('.crypto-search-dropdown')
  if (!inCryptoSearch) {
    showCryptoResults.value = false
    showCryptoSearchResults.value = false
  }

  const inForexSearch =
    target.closest('.forex-currency-container') || target.closest('.forex-search-dropdown')
  if (!inForexSearch) {
    showForexCurrencyResults.value = false
  }
}

// Pre-fill form when editing
watch(() => props.accountToEdit, async (account) => {
  if (!account) {
    resetForm()
    return
  }

  // In name-only mode, just set the name and return
  if (props.nameOnly) {
    form.value.name = account.name
    return
  }

  // Ensure data is loaded before pre-filling
  if (popularCryptos.value.length === 0 || popularMetals.value.length === 0 || allSupportedCurrencies.value.length === 0) {
    await Promise.all([
      loadCryptoData(),
      loadCommodityData(),
      loadCurrencies()
    ])
  }

  // Pre-fill form with account data
  form.value.name = account.name
  form.value.initialBalance = account.current_balance || 0

  const category = account.account_type?.category
  
  if (category === 'on_budget') {
    form.value.accountCategory = 'on_budget'
  } else if (category === 'off_budget_main_currency') {
    form.value.accountCategory = 'off_budget'
  } else if (['stocks', 'crypto', 'commodities', 'forex'].includes(category || '')) {
    form.value.accountCategory = 'investment'
    form.value.assetClass = category as 'stocks' | 'crypto' | 'commodities' | 'forex'
    
    if (category === 'stocks' && account.asset_symbol) {
      form.value.assetSymbol = account.asset_symbol
      // Try to find and select the stock
      try {
        // First try to search for the stock to get full details including exchange and quoteType
        const searchResults = await StockService.searchSecurities(account.asset_symbol)
        const foundStock = searchResults.find(s => s.symbol === account.asset_symbol)
        
        if (foundStock) {
          selectedStock.value = foundStock
          stockSearchQuery.value = `${account.asset_symbol} - ${foundStock.name}`
        } else {
          // If search fails, try to get quote and create a minimal StockSearchResult
          const quote = await StockService.getQuote(account.asset_symbol)
          if (quote) {
            selectedStock.value = {
              symbol: account.asset_symbol,
              name: quote.longName || account.asset_symbol,
              exchange: 'UNKNOWN',
              quoteType: 'EQUITY',
              regularMarketPrice: quote.regularMarketPrice || 0,
              currency: quote.currency || 'USD'
            }
            if (selectedStock.value) {
              stockSearchQuery.value = `${account.asset_symbol} - ${selectedStock.value.name}`
            }
          } else {
            // If quote fails, at least set the search query
            stockSearchQuery.value = account.asset_symbol
          }
        }
      } catch (e) {
        console.warn('Error fetching stock quote:', e)
        // Stock not found, but set the symbol and search query so user can see it
        form.value.assetSymbol = account.asset_symbol
        stockSearchQuery.value = account.asset_symbol
      }
    } else if (category === 'crypto') {
      // For crypto: asset_symbol is CoinGecko ID, currency_code is symbol (BTC, ETH)
      // First check popular cryptos
      if (popularCryptos.value.length > 0) {
        const foundInPopular = popularCryptos.value.find(
          c => c.id === account.asset_symbol || c.symbol.toUpperCase() === account.currency_code?.toUpperCase()
        )
        if (foundInPopular) {
          selectedCryptoCurrency.value = foundInPopular
          form.value.currencyCode = foundInPopular.symbol
          cryptoSearchQuery.value = `${foundInPopular.symbol} - ${foundInPopular.name}`
        }
      }
      
      // If not found in popular, search for it
      if (!selectedCryptoCurrency.value) {
        try {
          // Try searching by CoinGecko ID first (more reliable)
          if (account.asset_symbol) {
            const cryptosById = await CryptoService.searchCryptocurrencies(account.asset_symbol)
            const foundById = cryptosById.find(c => c.id === account.asset_symbol)
            if (foundById) {
              selectedCryptoCurrency.value = foundById
              form.value.currencyCode = foundById.symbol
              cryptoSearchQuery.value = `${foundById.symbol} - ${foundById.name}`
            }
          }
          
          // If still not found, try by symbol
          if (!selectedCryptoCurrency.value && account.currency_code) {
            const cryptosBySymbol = await CryptoService.searchCryptocurrencies(account.currency_code)
            const foundBySymbol = cryptosBySymbol.find(c => c.symbol.toUpperCase() === account.currency_code?.toUpperCase())
            if (foundBySymbol) {
              selectedCryptoCurrency.value = foundBySymbol
              form.value.currencyCode = foundBySymbol.symbol
              cryptoSearchQuery.value = `${foundBySymbol.symbol} - ${foundBySymbol.name}`
            }
          }
        } catch (e) {
          console.warn('Error searching for crypto:', e)
          // Fallback: at least set the currency code
          if (account.currency_code) {
            form.value.currencyCode = account.currency_code
          }
        }
      } else {
        // Make sure currency code is set even if found in popular
        form.value.currencyCode = selectedCryptoCurrency.value.symbol
      }
    } else if (category === 'forex' && account.currency_code) {
      form.value.currencyCode = account.currency_code
      // Find and select the forex currency
      const found = allSupportedCurrencies.value.find(c => c.code === account.currency_code)
      if (found) {
        selectedForexCurrency.value = found
        forexSearchQuery.value = `${found.code} - ${found.name}`
      }
    } else if (category === 'commodities' && account.asset_symbol) {
      // Find and select the commodity
      // Wait for commodities to load if not already loaded
      if (popularMetals.value.length === 0) {
        await loadCommodityData()
      }
      const found = popularMetals.value.find(m => m.id === account.asset_symbol)
      if (found) {
        selectedPreciousMetal.value = found
        form.value.currencyCode = found.symbol
      } else if (account.currency_code) {
        // Fallback: try to find by currency code (symbol)
        const foundBySymbol = popularMetals.value.find(m => m.symbol === account.currency_code)
        if (foundBySymbol) {
          selectedPreciousMetal.value = foundBySymbol
          form.value.currencyCode = foundBySymbol.symbol
        }
      }
    }
  }
}, { immediate: true })

// Initialize data on mount
// Watch for form changes that affect content to recheck scroll state
watch([() => form.value.accountCategory, () => form.value.assetClass], () => {
  // Delay to allow DOM to update
  setTimeout(checkScrollState, 50)
})

onMounted(async () => {
  // Auto-focus immediately without waiting for data loading - use double RAF for better timing
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      if (nameInputRef.value) {
        nameInputRef.value.focus()
        // Trigger focus-visible by simulating keyboard interaction
        nameInputRef.value.dispatchEvent(new KeyboardEvent('keydown', {
          key: 'Tab',
          bubbles: true,
          cancelable: true
        }))
      }
    })
  })

  // Load data in parallel without blocking auto-focus
  await Promise.all([
    loadPrimaryCurrency(),
    loadCurrencies(),
    loadCryptoData(),
    loadCommodityData()
  ])

  // Add click outside listener
  document.addEventListener('click', handleClickOutside)

  // Use ResizeObserver to detect content size changes and update scroll state
  if (scrollContainerRef.value) {
    resizeObserver = new ResizeObserver(() => {
      checkScrollState()
    })
    resizeObserver.observe(scrollContainerRef.value)
    // Also observe children for content changes
    const children = scrollContainerRef.value.children
    for (let i = 0; i < children.length; i++) {
      resizeObserver.observe(children[i])
    }
  }

  // Initial scroll state check with multiple delays to catch late renders
  setTimeout(checkScrollState, 50)
  setTimeout(checkScrollState, 150)
  setTimeout(checkScrollState, 300)
})

// Clean up on unmount
onUnmounted(() => {
  document.removeEventListener('click', handleClickOutside)
  resizeObserver?.disconnect()

  if (searchTimeout) {
    clearTimeout(searchTimeout)
  }
  if (cryptoSearchTimeout) {
    clearTimeout(cryptoSearchTimeout)
  }
  // No forex search timeout to clean up
})
</script>

<style scoped>
/* Scroll shadow indicators - sharp edge with soft fade */
.scroll-shadow-top {
  background: linear-gradient(
    to bottom,
    rgba(0, 0, 0, 0.12) 0%,
    rgba(0, 0, 0, 0.08) 15%,
    rgba(0, 0, 0, 0.03) 50%,
    rgba(0, 0, 0, 0) 100%
  );
}

.scroll-shadow-bottom {
  background: linear-gradient(
    to top,
    rgba(0, 0, 0, 0.12) 0%,
    rgba(0, 0, 0, 0.08) 15%,
    rgba(0, 0, 0, 0.03) 50%,
    rgba(0, 0, 0, 0) 100%
  );
}

/* Dark mode scroll shadows - stronger for visibility */
:root.dark .scroll-shadow-top,
.dark .scroll-shadow-top {
  background: linear-gradient(
    to bottom,
    rgba(0, 0, 0, 0.4) 0%,
    rgba(0, 0, 0, 0.25) 15%,
    rgba(0, 0, 0, 0.1) 50%,
    rgba(0, 0, 0, 0) 100%
  );
}

:root.dark .scroll-shadow-bottom,
.dark .scroll-shadow-bottom {
  background: linear-gradient(
    to top,
    rgba(0, 0, 0, 0.4) 0%,
    rgba(0, 0, 0, 0.25) 15%,
    rgba(0, 0, 0, 0.1) 50%,
    rgba(0, 0, 0, 0) 100%
  );
}
</style> 