<template>
  <div id="app" class="h-screen bg-surface-secondary overflow-hidden">
    <!-- Global toast notifications -->
    <GlobalToast />
    <!-- Full-screen loader during auth resolving or initial authed load (not during recovery) -->
    <Transition name="fade-loader">
      <InitialLoader v-if="!isRecoverySession && showInitialLoader" />
    </Transition>
    <!-- Show auth modal when auth resolved and user not present -->
    <AuthModal v-if="showAuthModal" />
    <!-- Show onboarding modal when authenticated but setup not complete -->
    <OnboardingModal
      v-if="isAuthenticated && showOnboarding"
      @completed="handleOnboardingCompleted"
    />
    <!-- Add/Edit Transaction Modal -->
    <AddTransactionModal
      v-if="showAddTransactionModal"
      :transaction-to-edit="transactionToEdit"
      @close="handleTransactionModalClose"
      @added="handleTransactionAdded"
      @updated="handleTransactionUpdated"
    />
    <!-- Bug Report Modal -->
    <BugReportModal
      v-if="showBugReportModal"
      @close="showBugReportModal = false"
    />
    <!-- Demo mode banner -->
    <div
      v-if="auth.isDemoMode && canAccessApp"
      class="fixed top-0 left-0 right-0 z-[100] bg-primary-600 text-white text-center py-2 px-4 text-sm font-montserrat"
    >
      <span class="hidden lg:inline">You're viewing a demo account.
        <button @click="exitDemo" class="underline font-semibold ml-1 hover:opacity-80">Sign up</button>
        to start your own.
      </span>
      <span class="lg:hidden">Demo account.
        <button @click="exitDemo" class="underline font-semibold ml-1 hover:opacity-80">Sign up here</button>
      </span>
    </div>
    <!-- Render main app only when authenticated AND password reset not required AND onboarding complete -->
    <div v-if="canAccessApp && !loadingStore.isInitialLoading" class="flex h-full flex-col lg:flex-row" :class="{ 'pt-10': auth.isDemoMode }">
      <!-- Mobile/Tablet Header (hidden on desktop) -->
      <header
        v-if="route.name !== 'admin'"
        :class="['lg:hidden flex items-center justify-between px-4 bg-surface-primary border-b border-border-primary z-[80]', auth.isDemoMode ? 'h-[4.5rem] pt-2' : 'h-16']"
      >
        <!-- Hamburger/X Menu Button -->
        <button
          @click="toggleMiniSidebar"
          class="w-10 h-10 p-0 flex items-center justify-center transition-all hover:opacity-80"
          aria-label="Toggle menu"
        >
          <!-- Hamburger icon (when closed) -->
          <svg
            v-if="!isMiniSidebarOpen"
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            class="w-6 h-6 text-content-primary transition-transform duration-200"
          >
            <line x1="3" y1="6" x2="21" y2="6"></line>
            <line x1="3" y1="12" x2="21" y2="12"></line>
            <line x1="3" y1="18" x2="21" y2="18"></line>
          </svg>
          <!-- X icon (when open) -->
          <svg
            v-else
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            class="w-6 h-6 text-content-primary transition-transform duration-200"
          >
            <line x1="18" y1="6" x2="6" y2="18"></line>
            <line x1="6" y1="6" x2="18" y2="18"></line>
          </svg>
        </button>

        <!-- Logo with Wordmark (centered) -->
        <div class="absolute left-1/2 transform -translate-x-1/2 flex items-center gap-2">
          <img 
            :src="logoPath"
            alt="Finzen"
            class="w-7 h-7"
          />
          <h1 class="text-xl font-montserrat font-extrabold text-content-primary tracking-logo">
            Finzen
          </h1>
        </div>
        
        <!-- Right side buttons -->
        <div class="flex items-center gap-2">
          <!-- Refresh Button -->
          <button
            class="w-10 h-10 p-0 flex items-center justify-center rounded-full text-content-secondary hover:text-content-primary hover:bg-surface-tertiary transition-all disabled:opacity-50"
            :disabled="isRefreshing"
            @click="handleGlobalRefresh(true)"
            aria-label="Refresh prices"
            title="Refresh prices"
          >
            <!-- Refresh arrow icon (Heroicons-like) -->
            <svg v-if="!isRefreshing" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" class="w-5 h-5">
              <path stroke-linecap="round" stroke-linejoin="round" d="M4.5 4.5v4.125h4.125M19.5 19.5v-4.125h-4.125M5.625 8.625a7.125 7.125 0 0111.254-3.939L21 8.25M18.375 15.375A7.125 7.125 0 016.746 19.314L3 15.75"/>
            </svg>
            <!-- Spinning refresh arrow while updating -->
            <svg v-else xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" class="w-5 h-5 animate-spin">
              <path stroke-linecap="round" stroke-linejoin="round" d="M4.5 4.5v4.125h4.125M19.5 19.5v-4.125h-4.125M5.625 8.625a7.125 7.125 0 0111.254-3.939L21 8.25M18.375 15.375A7.125 7.125 0 016.746 19.314L3 15.75"/>
            </svg>
          </button>
          
          <!-- Add Transaction Button (hidden in demo mode) -->
          <button
            v-if="!auth.isDemoMode"
            @click="handleAddTransaction"
            :class="[
              'w-8 h-8 p-0 flex items-center justify-center rounded-full transition-all',
              themeStore.theme === 'dark'
                ? 'bg-white text-black hover:bg-gray-100'
                : 'bg-black text-white hover:bg-gray-800'
            ]"
            aria-label="Add Transaction"
            title="Add Transaction"
          >
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" class="w-4 h-4">
              <line x1="12" y1="5" x2="12" y2="19"></line>
              <line x1="5" y1="12" x2="19" y2="12"></line>
            </svg>
          </button>
        </div>
      </header>

      <!-- Sidebar (hidden on admin route and on mobile/tablet) -->
      <aside
        v-if="route.name !== 'admin'"
        ref="sidebarRef"
        :class="[
          'hidden lg:flex bg-surface-primary shadow-sm flex-col h-full overflow-hidden transition-all duration-300',
          isSidebarCollapsed ? 'w-20' : 'w-60'
        ]"
      >
        <!-- Header -->
        <div :class="['flex-shrink-0 transition-all duration-300', isSidebarCollapsed ? 'p-4' : 'p-6']">
          <!-- Expanded Header -->
          <Transition name="fade-expand" mode="out-in">
            <div v-if="!isSidebarCollapsed" key="expanded">
              <div class="flex items-center justify-between">
                <h1 
                  class="text-2xl font-montserrat font-extrabold text-content-primary tracking-logo cursor-pointer hover:opacity-80 transition-opacity"
                  @click="toggleSidebar"
                  title="Collapse sidebar"
                >
                  Finzen
                </h1>
                <button
                  class="ml-3 text-content-secondary hover:text-content-primary disabled:opacity-50"
                  :disabled="isRefreshing"
                  @click="handleGlobalRefresh(true)"
                  aria-label="Refresh prices"
                  title="Refresh prices"
                >
                  <!-- Refresh arrow icon (Heroicons-like) -->
                  <svg v-if="!isRefreshing" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" class="w-5 h-5">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M4.5 4.5v4.125h4.125M19.5 19.5v-4.125h-4.125M5.625 8.625a7.125 7.125 0 0111.254-3.939L21 8.25M18.375 15.375A7.125 7.125 0 016.746 19.314L3 15.75"/>
                  </svg>
                  <!-- Spinning refresh arrow while updating -->
                  <svg v-else xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" class="w-5 h-5 animate-spin">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M4.5 4.5v4.125h4.125M19.5 19.5v-4.125h-4.125M5.625 8.625a7.125 7.125 0 0111.254-3.939L21 8.25M18.375 15.375A7.125 7.125 0 016.746 19.314L3 15.75"/>
                  </svg>
                </button>
              </div>
              <div class="mt-1 flex items-center justify-between min-w-0">
                <div class="text-sm font-montserrat font-normal text-content-primary whitespace-nowrap overflow-hidden"><AnimatedNumber :value="totalNetWorth" :formatter="formatCurrency" /></div>
                <button
                  class="ml-2 text-[10px] whitespace-nowrap font-montserrat font-semibold flex-shrink-0 transition-opacity"
                  :class="[
                    changeAbs !== null ? (changeAbs >= 0 ? 'text-profit' : 'text-loss') : 'text-gray-500',
                    isComputingChange ? 'opacity-60' : ''
                  ]"
                  @click="cycleRange"
                  aria-label="Change indicator"
                  :disabled="isComputingChange"
                >
                  <span v-if="changePct !== null" class="inline-flex items-center">
                    <span>{{ pctText }}</span>
                    <span class="mx-1">|</span>
                    <span>{{ rangeLabel }}</span>
                  </span>
                  <span v-else-if="isComputingChange" class="inline-flex items-center">
                    <svg class="w-3 h-3 animate-spin mr-1" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                      <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
                      <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                    </svg>
                    <span>{{ rangeLabel }}</span>
                  </span>
                  <span v-else>--</span>
                </button>
              </div>
            </div>
            <!-- Collapsed Header (Logo only) -->
            <div v-else key="collapsed" class="flex flex-col items-center gap-2">
              <img 
                :src="logoPath"
                alt="Finzen"
                class="w-10 h-10 cursor-pointer hover:opacity-80 transition-opacity"
                @click="toggleSidebar"
                title="Expand sidebar"
              />
            </div>
          </Transition>
        </div>
        
        <!-- Navigation -->
        <nav :class="['flex-1 transition-all duration-300', isSidebarCollapsed ? 'px-2' : 'px-4']">
          <ul :class="['space-y-3', isSidebarCollapsed ? 'flex flex-col items-center' : '']">
            <li>
              <router-link 
                to="/" 
                :class="[
                  'sidebar-item basic3d-light dark:basic3d-dark',
                  isSidebarCollapsed ? 'sidebar-item-collapsed' : ''
                ]"
                :title="isSidebarCollapsed ? 'Dashboard' : ''"
              >
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#E8555D" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" :class="isSidebarCollapsed ? 'w-6 h-6' : 'w-6 h-6 mr-3'">
                  <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path>
                </svg>
                <span v-if="!isSidebarCollapsed">Dashboard</span>
              </router-link>
            </li>
            <li>
              <router-link 
                to="/budget" 
                :class="[
                  'sidebar-item basic3d-light dark:basic3d-dark',
                  isSidebarCollapsed ? 'sidebar-item-collapsed' : ''
                ]"
                :title="isSidebarCollapsed ? 'Budget' : ''"
              >
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#FA8231" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" :class="isSidebarCollapsed ? 'w-6 h-6' : 'w-6 h-6 mr-3'">
                  <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
                  <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
                </svg>
                <span v-if="!isSidebarCollapsed">Budget</span>
              </router-link>
            </li>
            <li>
              <router-link 
                to="/transactions" 
                :class="[
                  'sidebar-item basic3d-light dark:basic3d-dark',
                  isSidebarCollapsed ? 'sidebar-item-collapsed' : ''
                ]"
                :title="isSidebarCollapsed ? 'Transactions' : ''"
              >
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#45AAF2" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" :class="isSidebarCollapsed ? 'w-6 h-6' : 'w-6 h-6 mr-3'">
                  <line x1="8" y1="6" x2="21" y2="6"></line>
                  <line x1="8" y1="12" x2="21" y2="12"></line>
                  <line x1="8" y1="18" x2="21" y2="18"></line>
                  <line x1="3" y1="6" x2="3.01" y2="6"></line>
                  <line x1="3" y1="12" x2="3.01" y2="12"></line>
                  <line x1="3" y1="18" x2="3.01" y2="18"></line>
                </svg>
                <span v-if="!isSidebarCollapsed">Transactions</span>
              </router-link>
            </li>
            <li>
              <router-link
                to="/statistics"
                :class="[
                  'sidebar-item basic3d-light dark:basic3d-dark',
                  isSidebarCollapsed ? 'sidebar-item-collapsed' : ''
                ]"
                :title="isSidebarCollapsed ? 'Statistics' : ''"
              >
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#A55EEA" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" :class="isSidebarCollapsed ? 'w-6 h-6' : 'w-6 h-6 mr-3'">
                  <line x1="18" y1="20" x2="18" y2="10"></line>
                  <line x1="12" y1="20" x2="12" y2="4"></line>
                  <line x1="6" y1="20" x2="6" y2="14"></line>
                </svg>
                <span v-if="!isSidebarCollapsed">Statistics</span>
              </router-link>
            </li>
            <!-- Add Transaction Button (hidden in demo mode) -->
            <li v-if="!auth.isDemoMode">
              <button
                @click="handleAddTransaction"
                :class="[
                  'add-transaction-btn',
                  isSidebarCollapsed ? 'add-transaction-btn-collapsed' : ''
                ]"
                :title="isSidebarCollapsed ? 'Add Transaction' : ''"
              >
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <line x1="12" y1="5" x2="12" y2="19"></line>
                  <line x1="5" y1="12" x2="19" y2="12"></line>
                </svg>
                <span v-if="!isSidebarCollapsed">Add Transaction</span>
              </button>
            </li>
          </ul>
        </nav>

        <!-- Help Button (above Report Bug) -->
        <div :class="['flex-shrink-0 transition-all duration-300', isSidebarCollapsed ? 'px-2 pb-2 flex justify-center' : 'px-4 pb-2']">
          <a
            href="https://docs.finzen.org"
            target="_blank"
            rel="noopener noreferrer"
            :class="[
              'help-btn',
              isSidebarCollapsed ? 'help-btn-collapsed' : ''
            ]"
            :title="isSidebarCollapsed ? 'Help' : ''"
          >
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="12" cy="12" r="10"></circle>
              <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"></path>
              <line x1="12" y1="17" x2="12.01" y2="17"></line>
            </svg>
            <span v-if="!isSidebarCollapsed">Help</span>
            <svg v-if="!isSidebarCollapsed" class="help-btn-external-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path>
              <polyline points="15 3 21 3 21 9"></polyline>
              <line x1="10" y1="14" x2="21" y2="3"></line>
            </svg>
          </a>
        </div>

        <!-- Bug Report Button (above Settings) — hidden in demo mode -->
        <div v-if="!auth.isDemoMode" :class="['flex-shrink-0 transition-all duration-300', isSidebarCollapsed ? 'px-2 pb-2 flex justify-center' : 'px-4 pb-2']">
          <button
            @click="showBugReportModal = true"
            :class="[
              'bug-report-btn',
              isSidebarCollapsed ? 'bug-report-btn-collapsed' : ''
            ]"
            :title="isSidebarCollapsed ? 'Report Bug' : ''"
          >
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z"/>
            </svg>
            <span v-if="!isSidebarCollapsed">Report Bug</span>
          </button>
        </div>

        <!-- Settings at bottom (or Sign Up in demo mode) -->
        <div :class="['flex-shrink-0 transition-all duration-300', isSidebarCollapsed ? 'px-2 pb-2 flex justify-center' : 'pb-4']">
          <!-- Demo mode: Sign Up link -->
          <button
            v-if="auth.isDemoMode"
            @click="auth.signOut(); $router.push('/')"
            :class="[
              'sidebar-item settings-link',
              isSidebarCollapsed ? 'sidebar-item-collapsed justify-center' : ''
            ]"
            :title="isSidebarCollapsed ? 'Sign Up' : ''"
          >
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" :class="isSidebarCollapsed ? 'w-6 h-6' : 'w-[26.4px] h-[26.4px] mr-3'">
              <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"></path>
              <polyline points="10 17 15 12 10 7"></polyline>
              <line x1="15" y1="12" x2="3" y2="12"></line>
            </svg>
            <span v-if="!isSidebarCollapsed">Sign Up / Log In</span>
          </button>
          <!-- Normal mode: Settings link -->
          <router-link
            v-else
            to="/settings"
            :class="[
              'sidebar-item settings-link',
              isSidebarCollapsed ? 'sidebar-item-collapsed justify-center' : ''
            ]"
            :title="isSidebarCollapsed ? 'Settings' : ''"
          >
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" :class="isSidebarCollapsed ? 'w-6 h-6' : 'w-[26.4px] h-[26.4px] mr-3'">
              <path d="M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58a.49.49 0 0 0 .12-.61l-1.92-3.32a.488.488 0 0 0-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54a.484.484 0 0 0-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L3.16 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58a.49.49 0 0 0-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z"/>
            </svg>
            <span v-if="!isSidebarCollapsed">Settings</span>
          </router-link>
        </div>
      </aside>
      <!-- Main Content Area -->
      <main class="flex-1 overflow-y-auto h-full shadow-page-left lg:pb-0">
        <RouterView v-slot="{ Component }">
          <KeepAlive>
            <component :is="Component" />
          </KeepAlive>
        </RouterView>
      </main>

      <!-- Mini Sidebar Overlay (mobile/tablet only) -->
      <Transition name="sidebar-overlay">
        <div
          v-if="isMiniSidebarOpen && route.name !== 'admin'"
          class="lg:hidden fixed top-16 right-0 bottom-0 left-0 bg-black bg-opacity-50 z-[70]"
          @click="closeMiniSidebar"
        />
      </Transition>

      <!-- Mini Sidebar (mobile/tablet only) -->
      <Transition name="mini-sidebar">
        <aside
          v-if="isMiniSidebarOpen && route.name !== 'admin'"
          :class="['lg:hidden fixed left-0 bottom-0 w-20 bg-surface-primary shadow-lg z-[70] flex flex-col', auth.isDemoMode ? 'top-[6.5rem]' : 'top-16']"
        >
          <!-- Navigation -->
          <nav class="flex-1 px-2 pt-4">
            <ul class="space-y-3 flex flex-col items-center">
              <li>
                <router-link 
                  to="/" 
                  @click="closeMiniSidebar"
                  class="sidebar-item basic3d-light dark:basic3d-dark sidebar-item-collapsed"
                  title="Dashboard"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#E8555D" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="w-6 h-6">
                    <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path>
                  </svg>
                </router-link>
              </li>
              <li>
                <router-link 
                  to="/budget" 
                  @click="closeMiniSidebar"
                  class="sidebar-item basic3d-light dark:basic3d-dark sidebar-item-collapsed"
                  title="Budget"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#FA8231" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="w-6 h-6">
                    <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
                    <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
                  </svg>
                </router-link>
              </li>
              <li>
                <router-link 
                  to="/transactions" 
                  @click="closeMiniSidebar"
                  class="sidebar-item basic3d-light dark:basic3d-dark sidebar-item-collapsed"
                  title="Transactions"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#45AAF2" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="w-6 h-6">
                    <line x1="8" y1="6" x2="21" y2="6"></line>
                    <line x1="8" y1="12" x2="21" y2="12"></line>
                    <line x1="8" y1="18" x2="21" y2="18"></line>
                    <line x1="3" y1="6" x2="3.01" y2="6"></line>
                    <line x1="3" y1="12" x2="3.01" y2="12"></line>
                    <line x1="3" y1="18" x2="3.01" y2="18"></line>
                  </svg>
                </router-link>
              </li>
              <li>
                <router-link
                  to="/statistics"
                  @click="closeMiniSidebar"
                  class="sidebar-item basic3d-light dark:basic3d-dark sidebar-item-collapsed"
                  title="Statistics"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#A55EEA" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="w-6 h-6">
                    <line x1="18" y1="20" x2="18" y2="10"></line>
                    <line x1="12" y1="20" x2="12" y2="4"></line>
                    <line x1="6" y1="20" x2="6" y2="14"></line>
                  </svg>
                </router-link>
              </li>
            </ul>
          </nav>

          <!-- Help Button (above Report Bug) -->
          <div class="flex-shrink-0 px-2 pb-2 flex justify-center">
            <a
              href="https://docs.finzen.org"
              target="_blank"
              rel="noopener noreferrer"
              class="help-btn help-btn-collapsed"
              title="Help"
            >
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <circle cx="12" cy="12" r="10"></circle>
                <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"></path>
                <line x1="12" y1="17" x2="12.01" y2="17"></line>
              </svg>
            </a>
          </div>

          <!-- Bug Report Button (above Settings) — hidden in demo mode -->
          <div v-if="!auth.isDemoMode" class="flex-shrink-0 px-2 pb-2 flex justify-center">
            <button
              @click="handleMiniSidebarBugReport"
              class="bug-report-btn bug-report-btn-collapsed"
              title="Report Bug"
            >
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z"/>
              </svg>
            </button>
          </div>

          <!-- Settings / Sign Up at bottom -->
          <div class="flex-shrink-0 px-2 pb-2 flex justify-center border-t border-border-primary pt-2">
            <!-- Demo mode: Sign Up -->
            <button
              v-if="auth.isDemoMode"
              @click="auth.signOut(); closeMiniSidebar(); $router.push('/')"
              class="sidebar-item settings-link sidebar-item-collapsed justify-center"
              title="Sign Up / Log In"
            >
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="w-6 h-6">
                <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"></path>
                <polyline points="10 17 15 12 10 7"></polyline>
                <line x1="15" y1="12" x2="3" y2="12"></line>
              </svg>
            </button>
            <!-- Normal mode: Settings -->
            <router-link
              v-else
              to="/settings"
              @click="closeMiniSidebar"
              class="sidebar-item settings-link sidebar-item-collapsed justify-center"
              title="Settings"
            >
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" class="w-6 h-6">
                <path d="M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58a.49.49 0 0 0 .12-.61l-1.92-3.32a.488.488 0 0 0-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54a.484.484 0 0 0-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L3.16 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58a.49.49 0 0 0-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z"/>
              </svg>
            </router-link>
          </div>
        </aside>
      </Transition>
    </div>
    <!-- When authenticated but password reset required OR in recovery session, show only the reset page -->
    <div v-else-if="isAuthenticated && (auth.passwordResetRequired || isRecoverySession)" class="h-full">
      <RouterView />
    </div>
    <!-- Public routes (privacy, terms, login, register) - show without sidebar -->
    <div v-else-if="route.name && publicRoutes.includes(String(route.name))" class="h-full overflow-hidden">
      <RouterView />
    </div>
  </div>
</template>

<script setup lang="ts">
import { useAuthStore } from '@/stores/auth'
import { useThemeStore } from '@/stores/theme'
import { computed, ref, watch, onMounted, onBeforeUnmount, provide, defineAsyncComponent } from 'vue'
import AuthModal from '@/components/AuthModal.vue'
// Import logos as assets - Vite will inline them automatically (under 6KB)
import logoLight from '@/assets/icons/logo-light.webp'
import logoDark from '@/assets/icons/logo-dark.webp'
// Lazy load onboarding modal - only loads when needed (code splitting)
const OnboardingModal = defineAsyncComponent(() => 
  import('@/components/OnboardingModal.vue')
)
import { useAccounts } from '@/composables/useAccounts'
import { useOnboarding } from '@/composables/useOnboarding'
import { useNetWorthRealtime } from '@/composables/useNetWorthRealtime'
import type { RealtimeRange } from '@/utils/timeRanges'
import { supabase } from '@/supabase/client'
import { useRoute, useRouter } from 'vue-router'
import InitialLoader from '@/components/InitialLoader.vue'
import AnimatedNumber from '@/components/AnimatedNumber.vue'
import AddTransactionModal from '@/components/AddTransactionModal.vue'
import BugReportModal from '@/components/BugReportModal.vue'
import GlobalToast from '@/components/GlobalToast.vue'
import type { Transaction } from '@/types'
import { useLoadingStore } from '@/stores/loading'
import { usePrefetchStore } from '@/stores/prefetch'
import { usePriceDataStore, clearPriceDataModuleCaches } from '@/stores/priceData'
import { clearRealtimeModuleCaches } from '@/stores/realtime'
import { clearAllPricingCaches } from '@/utils/pricing'
import { closePriceCacheDB } from '@/utils/indexedDB'
import { appCacheCloseDB } from '@/utils/appCache'
import { sanitizeRedirect } from '@/utils/navigation'
import { TIME, REFRESH } from '@/constants'
import { useToastStore } from '@/stores/toast'
import { supabaseEvents } from '@/supabase/events'

const auth = useAuthStore()
const toast = useToastStore()

// Demo mode: exit demo and navigate to register
const exitDemo = async () => {
  await auth.signOut({ remote: false })
  router.push('/register')
}

// Listen for network errors and show toast
supabaseEvents.on('network-error', ({ isTimeout }) => {
  toast.error(
    isTimeout
      ? 'Request timed out. Please check your connection.'
      : 'Connection issue. Please check your network.'
  )
})
const themeStore = useThemeStore()
const route = useRoute()
const router = useRouter()
const loadingStore = useLoadingStore()

// Onboarding
const { needsOnboarding, clearCache: clearOnboardingCache } = useOnboarding()
const showOnboarding = ref(false)

// Handle onboarding completion - redirect to dashboard
const handleOnboardingCompleted = () => {
  showOnboarding.value = false
  // Redirect to dashboard if not already there
  if (route.path !== '/') {
    router.replace('/')
  }
}

// Check if user needs onboarding after authentication
watch(() => auth.user, async (user) => {
  if (user) {
    try {
      const needs = await needsOnboarding()
      if (needs) {
        // Preload onboarding chunk in the background for smooth transition
        // This ensures the modal and icons are ready when we show it
        import('@/components/OnboardingModal.vue').catch(() => {
          // Silently handle preload failures - component will load on demand
        })
      }
      showOnboarding.value = needs
    } catch (err) {
      console.error('Error checking onboarding status:', err)
      showOnboarding.value = false
    }
  }
}, { immediate: true })

// Sidebar collapse state
const SIDEBAR_COLLAPSED_KEY = 'finzen.sidebarCollapsed'
const isSidebarCollapsed = ref(false)

// Mini sidebar state (mobile/tablet)
const isMiniSidebarOpen = ref(false)

// Add Transaction Modal state
const showAddTransactionModal = ref(false)
const transactionToEdit = ref<Transaction | null>(null)

// Demo mode guard for adding transactions
const handleAddTransaction = () => {
  if (auth.isDemoMode) {
    toast.show({
      message: 'This is a demo account. Sign up to manage your own finances!',
      type: 'info',
    })
    return
  }
  showAddTransactionModal.value = true
}

// Provide function to open add transaction modal
provide('openAddTransactionModal', () => {
  if (auth.isDemoMode) {
    toast.show({ message: 'This is a demo account. Sign up to manage your own finances!', type: 'info' })
    return
  }
  transactionToEdit.value = null
  showAddTransactionModal.value = true
})

// Provide function to open edit transaction modal
provide('openEditTransactionModal', (transaction: Transaction) => {
  if (auth.isDemoMode) {
    toast.show({ message: 'This is a demo account. Sign up to manage your own finances!', type: 'info' })
    return
  }
  transactionToEdit.value = transaction
  showAddTransactionModal.value = true
})

const handleTransactionModalClose = () => {
  showAddTransactionModal.value = false
  transactionToEdit.value = null
}

const handleTransactionUpdated = () => {
  handleTransactionAdded() // Refresh the same way as adding
}

// Bug Report Modal state
const showBugReportModal = ref(false)

const handleTransactionAdded = async () => {
  // Refresh transactions and account balances
  try {
    const { useTransactionsStore } = await import('@/stores/transactions')
    const tStore = useTransactionsStore()
    await tStore.fetchTransactions(undefined, { force: true })

    const { useAccountsStore } = await import('@/stores/accounts')
    const accountsStore = useAccountsStore()
    await accountsStore.fetchAccounts()
  } catch (err) {
    console.warn('Error refreshing after transaction add:', err)
  }
}

// Load sidebar state from localStorage
const loadSidebarState = () => {
  try {
    const saved = localStorage.getItem(SIDEBAR_COLLAPSED_KEY)
    if (saved !== null) {
      isSidebarCollapsed.value = saved === 'true'
    }
  } catch {}
}
loadSidebarState()

// Toggle sidebar and persist state
const toggleSidebar = () => {
  isSidebarCollapsed.value = !isSidebarCollapsed.value
  try {
    localStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(isSidebarCollapsed.value))
  } catch {}
}

// Mini sidebar toggle handlers (mobile/tablet)
const toggleMiniSidebar = () => {
  isMiniSidebarOpen.value = !isMiniSidebarOpen.value
}

const closeMiniSidebar = () => {
  isMiniSidebarOpen.value = false
}

const handleMiniSidebarBugReport = () => {
  closeMiniSidebar()
  showBugReportModal.value = true
}

// Logo based on theme - using inlined assets
const logoPath = computed(() => {
  return themeStore.theme === 'dark' ? logoDark : logoLight
})

// Detect recovery session from URL hash to prevent race condition
const isRecoverySession = ref(false)
const checkRecoverySession = () => {
  isRecoverySession.value = window.location.hash.includes('type=recovery')
}
checkRecoverySession()

// Watch for hash changes (in case user navigates)
watch(() => window.location.hash, checkRecoverySession)

const isAuthenticated = computed(() => !!auth.user && !auth.loading)
const canAccessApp = computed(() => {
  // Only check recovery session status if we're on the reset page
  // On all other routes, just check auth and password reset status
  const onResetPage = route.path === '/auth/reset'
  const inRecoveryMode = onResetPage && isRecoverySession.value

  return isAuthenticated.value && !auth.passwordResetRequired && !inRecoveryMode && !showOnboarding.value
})
// Public routes that don't require authentication
const publicRoutes = ['login', 'register', 'privacy', 'terms', 'password-reset', 'not-found', 'demo']
const showAuthModal = computed(() => {
  // Don't show auth modal on public routes
  if (route.name && publicRoutes.includes(String(route.name))) {
    return false
  }
  return !auth.user && !auth.loading
})

const FORCE_INITIAL_LOADER_KEY = 'finzen.forceInitialLoader'
const FORCE_INITIAL_LOADER_EVENT = 'finzen:force-initial-loader'
const shouldForceInitialLoader = ref(false)
const syncForceInitialLoaderFlag = () => {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return
    shouldForceInitialLoader.value = window.sessionStorage.getItem(FORCE_INITIAL_LOADER_KEY) === '1'
  } catch {
    shouldForceInitialLoader.value = false
  }
}
syncForceInitialLoaderFlag()
let forceLoaderListener: ((event: Event) => void) | null = null

// Debounce the initial loader so fast (cached) paths never show it
const loaderDelayMs = 180
const loaderTimer = ref<number | null>(null)
const authLoaderActive = computed(() => auth.loading)
const initialLoaderActive = computed(() => canAccessApp.value && loadingStore.isInitialLoading && !loadingStore.hasCompletedInitial)
const forceLoaderActive = computed(() => shouldForceInitialLoader.value && canAccessApp.value && !loadingStore.hasCompletedInitial)
const showInitialLoader = ref(false)

// Show immediately for real initial loads; debounce only the brief auth resolve flashes
watch([authLoaderActive, initialLoaderActive, forceLoaderActive], ([authActive, initActive, forcedActive]) => {
  if (initActive || forcedActive) {
    if (loaderTimer.value !== null) {
      window.clearTimeout(loaderTimer.value)
      loaderTimer.value = null
    }
    showInitialLoader.value = true
    return
  }

  if (authActive) {
    // Already showing or pending -> keep
    if (loaderTimer.value !== null || showInitialLoader.value) return
    loaderTimer.value = window.setTimeout(() => {
      showInitialLoader.value = true
      loaderTimer.value = null
    }, loaderDelayMs)
    return
  }

  // Neither auth nor init loading -> hide and cancel pending timer
  if (loaderTimer.value !== null) {
    window.clearTimeout(loaderTimer.value)
    loaderTimer.value = null
  }
  showInitialLoader.value = false
}, { immediate: true })

watch(() => loadingStore.hasCompletedInitial, (completed) => {
  if (completed) {
    shouldForceInitialLoader.value = false
    try {
      if (typeof window !== 'undefined' && window.sessionStorage) {
        window.sessionStorage.removeItem(FORCE_INITIAL_LOADER_KEY)
        window.dispatchEvent(new CustomEvent(FORCE_INITIAL_LOADER_EVENT, { detail: false }))
      }
    } catch {}
  }
})

// Sidebar ref for preventing scroll (used in template)
// @ts-expect-error - used in template ref
const sidebarRef = ref<HTMLElement | null>(null)

// Accounts and formatting
const { totalNetWorth, formatCurrency, refreshAllPricesFromHub, pricesRefreshing } = useAccounts()
// Local UI refreshing state to ensure spinner shows during manual checks even when cache is fresh
const refreshingUi = ref(false)
const isRefreshing = computed(() => Boolean(pricesRefreshing.value) || refreshingUi.value)

// Realtime change computation
const { buildSeries } = useNetWorthRealtime()

const RANGE_SEQUENCE: Array<{ key: RealtimeRange; hover: string }> = [
  { key: '1H', hover: '1H' },
  { key: '1D', hover: '24H' },
  { key: '1M', hover: '1M' },
  { key: '1Y', hover: '1Y' },
  { key: 'All-time', hover: 'All Time' }
]

const STORAGE_KEY = 'finzen.sidebarRange'
const selectedRangeIdx = ref(0)
const changeAbs = ref<number | null>(null)
const changePct = ref<number | null>(null)
const isComputingChange = ref(false)

// Request counter to track current computation and ignore stale results
let computationRequestId = 0
// Track the ID of the computation that should manage loading state
let activeComputationId = 0

// removed unused arrow computed

const pctText = computed(() => {
  if (changePct.value == null) return '--'
  const v = Math.abs(changePct.value)
  const sign = (changeAbs.value != null)
    ? (changeAbs.value > 0 ? '+' : (changeAbs.value < 0 ? '-' : ''))
    : (changePct.value > 0 ? '+' : (changePct.value < 0 ? '-' : ''))
  return `${sign}${v.toFixed(2)}%`
})

const rangeLabel = computed(() => {
  const h = RANGE_SEQUENCE[selectedRangeIdx.value].hover
  // normalize 24H casing
  return h === '24H' ? '24h' : h
})

const cycleRange = () => {
  selectedRangeIdx.value = (selectedRangeIdx.value + 1) % RANGE_SEQUENCE.length
}

const recomputeChange = async () => {
  // Capture the current range index and increment request ID
  const currentRangeIdx = selectedRangeIdx.value
  const currentRequestId = ++computationRequestId
  activeComputationId = currentRequestId
  
  // Immediately show loading state and clear previous values to show spinner
  isComputingChange.value = true
  changeAbs.value = null
  changePct.value = null
  
  try {
    const key = RANGE_SEQUENCE[currentRangeIdx].key
    const series = await buildSeries(key)
    
    // Check if this computation is still valid (no newer request started)
    if (currentRequestId !== activeComputationId) {
      return
    }
    
    const values = series
      .map(p => (typeof p.v === 'number' ? (p.v as number) : null))
      .filter((x): x is number => typeof x === 'number')

    // Double-check range hasn't changed before updating
    if (currentRangeIdx !== selectedRangeIdx.value || currentRequestId !== activeComputationId) {
      return
    }

    // Insufficient data - keep values as null to show placeholder
    if (values.length < 2) {
      // Final check before updating
      if (currentRangeIdx === selectedRangeIdx.value && currentRequestId === activeComputationId) {
        changeAbs.value = null
        changePct.value = null
        isComputingChange.value = false
      }
      return
    }

    const start = values[0]
    // Align last value with current totalNetWorth for consistency (same as Dashboard)
    const end = Number(totalNetWorth.value || 0)
    const abs = end - start
    const pct = start !== 0 ? (abs / start) * 100 : 0
    
    // Final check before updating state
    if (currentRangeIdx === selectedRangeIdx.value && currentRequestId === activeComputationId) {
      changeAbs.value = abs
      changePct.value = pct
      isComputingChange.value = false
    }
  } catch {
    // Only update on error if this is still the current request
    if (currentRangeIdx === selectedRangeIdx.value && currentRequestId === activeComputationId) {
      // On error, keep as null to show placeholder
      changeAbs.value = null
      changePct.value = null
      isComputingChange.value = false
    }
  }
}

// Global refresh handler (mirrors Dashboard refresh behavior)
const handleGlobalRefresh = async (isManual = false) => {
  // Prevent concurrent refreshes
  if (refreshInProgress) return

  // Check if another tab refreshed recently - skip ONLY for automatic refreshes
  if (!isManual) {
    const now = Date.now()
    const timeSinceLastRefresh = now - lastRefreshTime
    if (timeSinceLastRefresh < REFRESH.COOLDOWN) {
      return
    }
  }

  const now = Date.now()
  const MIN_SPIN_MS = 250
  const start = performance.now()
  try {
    refreshInProgress = true
    refreshingUi.value = true
    lastRefreshTime = now

    // Import accounts to check if there are any
    const { useAccountsStore } = await import('@/stores/accounts')
    const accountsStore = useAccountsStore()

    // Skip refresh if no accounts exist yet (new user with no accounts)
    if (!accountsStore.accounts || accountsStore.accounts.length === 0) {
      return
    }

    // Single combined price-hub call (1 invoke instead of 4)
    await refreshAllPricesFromHub('manual')

    // Invalidate realtime cache so charts fetch fresh data with all intermediate datapoints
    const { useRealtimeStore } = await import('@/stores/realtime')
    const realtimeStore = useRealtimeStore()
    realtimeStore.invalidateCache()

    // Invalidate portfolio cache so overview modules fetch fresh monthly performance data
    const { clearPortfolioCache } = await import('@/composables/usePortfolioMetrics')
    clearPortfolioCache()

    // Broadcast account balance updates to other tabs
    if (refreshBC) {
      const balanceUpdates = accountsStore.accounts.map(account => ({
        accountId: account.id,
        current_balance: account.current_balance,
        current_balance_fiat: account.current_balance_fiat
      }))
      refreshBC.postMessage({
        type: 'balance-update',
        timestamp: lastRefreshTime,
        balances: balanceUpdates
      })
    }

  } catch (e) {
    console.warn('Global refresh failed:', e)
  } finally {
    const elapsed = performance.now() - start
    if (elapsed < MIN_SPIN_MS) {
      await new Promise(resolve => setTimeout(resolve, MIN_SPIN_MS - elapsed))
    }
    refreshingUi.value = false
    refreshInProgress = false
  }
}

// Periodic balance reconciliation to catch any discrepancies
const reconcileBalances = async () => {
  try {
    const lastReconciliation = localStorage.getItem('lastBalanceReconciliation')
    const now = Date.now()
    const oneDay = 24 * 60 * 60 * 1000
    
    // Run reconciliation once per day
    if (!lastReconciliation || (now - parseInt(lastReconciliation)) > oneDay) {
      const { useTransactionsStore } = await import('@/stores/transactions')
      const tStore = useTransactionsStore()
      
      // Check for integrity issues first
      const issues = await tStore.checkDataIntegrity()
      
      if (issues.length > 0) {
        console.warn(`[Reconciliation] Found ${issues.length} account(s) with balance discrepancies:`, 
          issues.map(i => `${i.account.name}: expected ${i.expected}, actual ${i.actual}`).join(', '))
        
        // Auto-fix by recalculating
        await tStore.recalculateAccountBalances()
        console.log('[Reconciliation] Auto-corrected balance discrepancies')
      } else {
        console.log('[Reconciliation] All account balances are correct')
      }
      
      localStorage.setItem('lastBalanceReconciliation', now.toString())
    }
  } catch (error) {
    console.error('[Reconciliation] Failed:', error)
    // Don't throw - reconciliation failures shouldn't break the app
  }
}

// Initialize accounts and compute change after authentication
watch(isAuthenticated, async (v) => {
  if (v) {
    // Parallelize all hydrations - they read from independent IndexedDB stores
    const [
      _priceResult,
      { hydrateAccountsSnapshot },
      { hydrateTransactionsSnapshot },
      { hydrateBudgetSnapshot, getDefaultBudgetMonthKey }
    ] = await Promise.all([
      usePriceDataStore().hydrateFromIndexedDB(),
      import('@/stores/accounts'),
      import('@/stores/transactions'),
      import('@/stores/budget')
    ])

    // Run hydrations in parallel
    // recomputeChange() removed from here - it will be triggered by selectedRangeIdx watcher
    // after loadUserSidebarRange() loads the correct preference from Supabase
    // This prevents duplicate computation with wrong range before Supabase loads
    await Promise.all([
      hydrateAccountsSnapshot(),
      hydrateTransactionsSnapshot(),
      hydrateBudgetSnapshot(getDefaultBudgetMonthKey())
    ])

    // Background prefetch is now handled AFTER Dashboard loads
    // This prevents competing with the main preloader for resources
    // (Moved to post-preloader section in runInitialLoadForRoute)
    
    // Run periodic reconciliation in background (non-blocking)
    void reconcileBalances()
  }
}, { immediate: true })

// Recompute when range or net worth changes
// Track if we're in initial load to prevent premature recompute
let isInitialLoad = true

watch(selectedRangeIdx, () => {
  // Skip recompute during initial load - the manual call after preloader will handle it
  // This prevents fetching data with zeros before accounts are initialized
  if (isInitialLoad) {
    return
  }

  void recomputeChange()
})
watch(totalNetWorth, () => { 
  // Skip recompute during initial load - the manual call after preloader will handle it
  // This prevents fetching data with zeros as accounts are still loading
  if (isInitialLoad) {
    return
  }
  
  void recomputeChange() 
})

watch(selectedRangeIdx, (idx) => {
  try {
    const key = RANGE_SEQUENCE[idx].key
    localStorage.setItem(STORAGE_KEY, key)
  } catch {}
})

// Auto-refresh every minute (15 seconds after the minute boundary)
// Enhanced with visibility detection and cross-tab coordination
let autoRefreshTimer: number | null = null
let refreshBC: BroadcastChannel | null = null
let lastRefreshTime = 0
let isTabVisible = true
let refreshInProgress = false

const scheduleNextAutoRefresh = () => {
  if (autoRefreshTimer !== null) {
    window.clearTimeout(autoRefreshTimer)
    autoRefreshTimer = null
  }

  // Don't schedule if tab is hidden
  if (!isTabVisible) {
    return
  }

  // Calculate milliseconds until 15 seconds after the next minute
  const now = new Date()
  const currentSeconds = now.getSeconds()
  const currentMs = now.getMilliseconds()

  // Time until next minute starts
  const msToNextMinute = (60 - currentSeconds) * TIME.SECOND - currentMs

  // Add 15 seconds to wait until 15 seconds after the minute boundary
  const msToRefresh = msToNextMinute + REFRESH.COOLDOWN

  autoRefreshTimer = window.setTimeout(async () => {
    // Check visibility again before refreshing (in case tab became hidden)
    if (document.visibilityState === 'visible') {
      await handleGlobalRefresh()
      scheduleNextAutoRefresh() // Schedule next refresh
    }
  }, msToRefresh)
}

// Handle visibility changes (tab hidden/shown)
const handleVisibilityChange = async () => {
  const wasVisible = isTabVisible
  isTabVisible = document.visibilityState === 'visible'

  if (!wasVisible && isTabVisible) {
    // Tab just became visible - re-check onboarding status in case it changed
    if (auth.user) {
      try {
        clearOnboardingCache() // Clear cache to force fresh check
        const needs = await needsOnboarding()
        showOnboarding.value = needs
      } catch (err) {
        console.error('Error re-checking onboarding status:', err)
      }
    }

    // Tab just became visible
    const now = Date.now()
    const timeSinceLastRefresh = now - lastRefreshTime

    // Only refresh if cooldown has passed and not currently refreshing
    if (timeSinceLastRefresh >= REFRESH.COOLDOWN && !refreshInProgress) {
      await handleGlobalRefresh()
    }

    // Resume timer schedule
    scheduleNextAutoRefresh()
  }
  // If tab became hidden, timer won't reschedule (but in-flight requests continue)
}

// Persist selection across sessions and start auto-refresh
onMounted(async () => {
  if (typeof window !== 'undefined') {
    forceLoaderListener = (event: Event) => {
      const detail = (event as CustomEvent<boolean>).detail
      shouldForceInitialLoader.value = Boolean(detail)
      if (!detail) {
        try { window.sessionStorage.removeItem(FORCE_INITIAL_LOADER_KEY) } catch {}
      }
    }
    window.addEventListener(FORCE_INITIAL_LOADER_EVENT, forceLoaderListener as EventListener)
  }

  // Initialize theme FIRST to prevent flash of wrong theme
  await themeStore.initialize()

  // Restore saved range preference
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (saved) {
      const idx = RANGE_SEQUENCE.findIndex(r => r.key === saved)
      if (idx >= 0) selectedRangeIdx.value = idx
    }
  } catch {}

  // Initialize BroadcastChannel for cross-tab coordination
  try {
    refreshBC = new BroadcastChannel('finzen-refresh')
    refreshBC.onmessage = async (event) => {
      if (event.data.type === 'balance-update') {
        // Another tab just refreshed and is sharing updated balances
        lastRefreshTime = Math.max(lastRefreshTime, event.data.timestamp)

        // Apply the balance updates to our local store
        const { useAccountsStore } = await import('@/stores/accounts')
        const accountsStore = useAccountsStore()
        if (event.data.balances && Array.isArray(event.data.balances)) {
          accountsStore.applyBalanceUpdates(event.data.balances)

          // Invalidate caches so UI updates with fresh data
          const { useRealtimeStore } = await import('@/stores/realtime')
          const realtimeStore = useRealtimeStore()
          realtimeStore.invalidateCache()

          const { clearPortfolioCache } = await import('@/composables/usePortfolioMetrics')
          clearPortfolioCache()
        }
      }
    }
  } catch (e) {
    console.warn('[Refresh] BroadcastChannel not supported:', e)
  }

  // Set up visibility detection
  document.addEventListener('visibilitychange', handleVisibilityChange)
  isTabVisible = document.visibilityState === 'visible'

  // Start auto-refresh timer (only if tab is visible)
  scheduleNextAutoRefresh()
})

// Clean up timer and listeners on unmount
onBeforeUnmount(() => {
  if (autoRefreshTimer !== null) {
    window.clearTimeout(autoRefreshTimer)
    autoRefreshTimer = null
  }
  document.removeEventListener('visibilitychange', handleVisibilityChange)
  if (refreshBC) {
    refreshBC.close()
    refreshBC = null
  }
  if (loaderTimer.value !== null) {
    window.clearTimeout(loaderTimer.value)
    loaderTimer.value = null
  }
  if (forceLoaderListener && typeof window !== 'undefined') {
    window.removeEventListener(FORCE_INITIAL_LOADER_EVENT, forceLoaderListener as EventListener)
    forceLoaderListener = null
  }
})

/**
 * CRITICAL: Global cleanup before page unload to prevent memory leaks
 * When the page is reloaded, module-level Maps and caches can remain in memory
 * if they have lingering references. This ensures everything is cleared.
 */
const handleBeforeUnload = () => {
  // Clear all module-level caches in stores and utilities
  clearPriceDataModuleCaches()
  clearRealtimeModuleCaches()
  clearAllPricingCaches()
  
  // CRITICAL: Close IndexedDB connections to prevent connection leaks
  // This prevents the "Internal error" that occurs when too many connections accumulate
  try {
    closePriceCacheDB()
    appCacheCloseDB()
  } catch (error) {
    console.warn('[Cleanup] Error closing IndexedDB:', error)
  }
  
  // Close BroadcastChannel
  if (refreshBC) {
    refreshBC.close()
    refreshBC = null
  }
  
  // Clear timer
  if (autoRefreshTimer !== null) {
    window.clearTimeout(autoRefreshTimer)
    autoRefreshTimer = null
  }
}

/**
 * Prevent BFCache from retaining this page in memory
 * BFCache can cause memory to accumulate across page refreshes
 */
const handlePageHide = (_event: PageTransitionEvent) => {
  // Run normal cleanup - caches are cleared even if page enters BFCache
  handleBeforeUnload()
}

// Register beforeunload handler immediately (not in onMounted, to catch early unloads)
if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', handleBeforeUnload)
  window.addEventListener('pagehide', handlePageHide as EventListener)
}

// Supabase-backed sync of preference (best-effort, silent on failure)
const loadUserSidebarRange = async () => {
  try {
    // Use auth store to avoid duplicate getUser calls
    const { useAuthStore } = await import('@/stores/auth')
    const a = useAuthStore()
    const user = a.user
    if (!user) return
    const { data } = await supabase
      .from('users')
      .select('settings')
      .eq('id', user.id)
      .single()
    const key = (data?.settings?.sidebarRange as string | undefined) || undefined
    if (key) {
      const idx = RANGE_SEQUENCE.findIndex(r => r.key === key)
      if (idx >= 0) {
        selectedRangeIdx.value = idx
      }
    }
  } catch {}
}

const saveUserSidebarRange = async () => {
  try {
    const { useAuthStore: useAuthStore2 } = await import('@/stores/auth')
    const a2 = useAuthStore2()
    const user = a2.user
    if (!user) return
    const key = RANGE_SEQUENCE[selectedRangeIdx.value].key
    // Merge settings JSON on the server
    const { data } = await supabase
      .from('users')
      .select('settings')
      .eq('id', user.id)
      .single()
    const current = (data?.settings as Record<string, unknown>) || {}
    const next = { ...current, sidebarRange: key }
    await supabase
      .from('users')
      .update({ settings: next, updated_at: new Date().toISOString() })
      .eq('id', user.id)
  } catch {}
}

// Reload theme after auth (sidebar range is loaded in initial loader watcher)
watch(isAuthenticated, async (v) => {
  if (v) {
    // Reload theme from Supabase when user logs in
    await themeStore.reloadFromSupabase()
  }
})

watch(selectedRangeIdx, () => { void saveUserSidebarRange() })

// ----- Initial full-screen loader orchestration -----
const runInitialLoadForRoute = async (targetRouteName?: string) => {
  // Auth page safety check - don't load app data on auth pages
  const effectiveRouteName = targetRouteName || route.name
  if (effectiveRouteName === 'login' || effectiveRouteName === 'register') {
    return // Don't load app data on auth pages
  }

  // Guard: Only run if not already completed AND not currently loading
  // UNLESS we're being called from the auth watcher (which sets isInitialLoading early)
  const alreadyHandled = loadingStore.hasCompletedInitial
  if (alreadyHandled) {
    return
  }

  try {
    // Check if user just logged out - if so, skip snapshot optimization
    const justLoggedOut = sessionStorage.getItem('finzen.just-logged-out') === '1'
    if (justLoggedOut) {
      sessionStorage.removeItem('finzen.just-logged-out')
    } else {
      const { loadAccountsSnapshot } = await import('@/stores/accounts')
      const snapshot = await loadAccountsSnapshot()
      if (snapshot && snapshot.timestamp) {
        const age = Date.now() - snapshot.timestamp
        const isVeryFresh = age < 5 * TIME.MINUTE // 5 minutes - trust local data with realtime sync handling cross-device changes
        if (isVeryFresh) {
          // SPECIAL CASE: If on Statistics page, verify all required data is cached before skipping
          if (effectiveRouteName === 'statistics') {
            const { useRealtimeStore } = await import('@/stores/realtime')
            const { usePortfolioMetrics } = await import('@/composables/usePortfolioMetrics')
            
            const realtimeStore = useRealtimeStore()
            const cached1Y = realtimeStore.getNetWorthSeries('1Y')
            const cached1D = realtimeStore.getNetWorthSeries('1D')
            const has1YData = cached1Y && cached1Y.labels.length > 0
            const has1DData = cached1D && cached1D.labels.length > 0

            // Check portfolio data freshness (for Overview tab Investment Returns chart)
            const portfolio = usePortfolioMetrics()
            const portfolioFresh = portfolio.isFresh()

            if (!has1YData || !has1DData || !portfolioFresh) {
              // Don't skip - proceed to load Statistics data
            } else {
              loadingStore.setProgress(100)
              loadingStore.finishInitial()
              return
            }
          } else {
            loadingStore.setProgress(100)
            loadingStore.finishInitial()
            return
          }
        }
      }
    }
  } catch (err) {
    console.warn('[InitialLoad] Failed to check snapshot freshness:', err)
  }

  const name = String(effectiveRouteName || 'dashboard')

  const complete = () => {
    loadingStore.setProgress(100)
    loadingStore.finishInitial()
  }

  const animateTask = async (
    task: () => Promise<void>, 
    start = 0, 
    end = 100,
    dataReadyPromise?: Promise<void>
  ) => {
    const clampedStart = Math.max(0, Math.min(100, start))
    const clampedEnd = Math.max(clampedStart, Math.min(100, end))
    const effectiveEnd = clampedEnd
    loadingStore.setProgress(clampedStart)

    const startTime = performance.now()
    const range = Math.max(0.1, effectiveEnd - clampedStart)
    let rafId: number | null = null
    let running = true
    let dataReady = false
    let hasJumpedTo95 = false
    
    // Track stuck progress at 95%+
    let stuckTimer: number | null = null
    let timeAt95Plus: number | null = null

    // Track when data is ready early (hot pizza optimization)
    if (dataReadyPromise) {
      void dataReadyPromise.then(() => { dataReady = true })
    }

    const runUpdate = () => {
      if (!running) return
      const elapsed = performance.now() - startTime
      const baseDuration = 800 // Slower animation to match typical load times
      const progressFraction = 1 - Math.exp(-elapsed / baseDuration)
      let next = Math.min(effectiveEnd, clampedStart + range * progressFraction)
      
      // HOT PIZZA OPTIMIZATION: If data arrives early, fast-forward to 95% and rush to completion
      if (dataReady && !hasJumpedTo95 && next < 95) {
        next = 95
        hasJumpedTo95 = true
        // Clear any stuck timer since we're finishing quickly
        if (stuckTimer !== null) {
          window.clearTimeout(stuckTimer)
          stuckTimer = null
        }
      }
      
      loadingStore.setProgress(next)
      
      // Track if progress is stuck at 95%+ for 1.5 seconds
      if (next >= 95 && !dataReady) {
        if (timeAt95Plus === null) {
          timeAt95Plus = performance.now()
          // Start timer to trigger stuck animation after 1.5s
          stuckTimer = window.setTimeout(() => {
            if (running && loadingStore.progress >= 95) {
              loadingStore.setProgressStuck(true)
            }
          }, 1500)
        }
      }
      
      // If data is ready and we're at 95%+, rush to completion with faster animation
      const isRushing = dataReady && next >= 95
      const threshold = isRushing ? 0.01 : 0.1
      
      if (next < effectiveEnd - threshold) {
        rafId = requestAnimationFrame(runUpdate)
      }
    }
    rafId = requestAnimationFrame(runUpdate)

    let taskError: unknown = null
    try {
      await task()
    } catch (err) {
      taskError = err
    } finally {
      running = false
      if (rafId !== null) cancelAnimationFrame(rafId)
      if (stuckTimer !== null) window.clearTimeout(stuckTimer)
      loadingStore.setProgressStuck(false)
    }

    // Set progress to completion immediately after task finishes
    loadingStore.setProgress(clampedEnd)

    if (taskError) throw taskError
  }

  if (name === 'dashboard') {
    loadingStore.beginInitial(100, 'Loading dashboard')
    const preloaderStartTime = performance.now()
    try {
      // 🍕 ORDER PIZZA EARLY: Start data fetching immediately, before animation
      // This allows the preloader to fast-forward when data arrives quickly (hot pizza optimization)
      
      // Parallelize dynamic imports to load modules simultaneously
      const [{ useAccounts }, { useNetWorthRealtime }, { useRealtimeStore }] = await Promise.all([
        import('@/composables/useAccounts'),
        import('@/composables/useNetWorthRealtime'),
        import('@/stores/realtime')
      ])
      
      const acc = useAccounts()
      const { buildSeries } = useNetWorthRealtime()
      const realtimeStore = useRealtimeStore()
      
      // Use the current selectedRangeIdx (already loaded from Supabase in auth watcher)
      // This ensures we preload the user's actual preference, not just localStorage default
      const preferredTimeframe = RANGE_SEQUENCE[selectedRangeIdx.value].key

      // CRITICAL: All work must happen INSIDE animateTask so the preloader stays visible
      // Run animation with data tracking - animation can fast-forward when data arrives early
      await animateTask(async () => {
        // CRITICAL: Initialize accounts FIRST before building series
        // buildSeries needs accounts to be loaded to calculate correct net worth values
        await acc.initialize()

        const pts = await buildSeries(preferredTimeframe)

        // Pre-populate legacy cache so Dashboard can read data synchronously on mount
        const labels = pts.map(p => p.t)
        const values = pts.map(p => p.v === null ? null : p.v)
        realtimeStore.setSeriesLegacy(preferredTimeframe, labels, values)
      }, 0, 100)
    } finally {
      // Ensure minimum display time to prevent jarring instant flash
      // Show preloader for at least 100ms for smooth UX (optimized for speed with caching)
      const elapsed = performance.now() - preloaderStartTime
      const MIN_DISPLAY_TIME = 100 // milliseconds
      if (elapsed < MIN_DISPLAY_TIME) {
        const remainingTime = MIN_DISPLAY_TIME - elapsed
        await new Promise(resolve => setTimeout(resolve, remainingTime))
      }

      await complete()
      
      // CRITICAL: Wait one more tick to let Dashboard mount and start rendering
      // This prevents the grey background flash
      await new Promise(resolve => setTimeout(resolve, 16)) // One frame at 60fps
    }
  } else if (name === 'budget') {
    // Check if data is fresh BEFORE showing loading overlay
    const { useBudgetStore } = await import('@/stores/budget')
    const b = useBudgetStore()
    const dataIsFresh = b.isFresh()

    if (dataIsFresh) {
      // Data already loaded from prefetch - skip loading overlay entirely
      loadingStore.setProgress(100)
      loadingStore.finishInitial()
    } else {
      // Data not fresh - show loading overlay and fetch
      loadingStore.beginInitial(100, 'Loading budget')
      try {
        await animateTask(async () => {
          const { useAccounts } = await import('@/composables/useAccounts')
          const acc = useAccounts()
          await acc.initialize()
          await b.fetchLedger()
        })
      } finally {
        await complete()
      }
    }
    void (async () => {
      try {
        const { useBudgetStore } = await import('@/stores/budget')
        const b = useBudgetStore()
        await b.fetchLedger({ force: true })
        await b.prefetchNetIncome()
      } catch (error) {
        console.warn('[InitialLoad] Budget background refresh failed:', error)
      }
    })()
  } else if (name === 'statistics') {
    // Statistics: prefetch all overview data during preloader
    loadingStore.beginInitial(100, 'Loading statistics')
    const preloaderStartTime = performance.now()
    try {
      // Parallelize dynamic imports
      const [{ useAccounts }, { usePrefetchStore }] = await Promise.all([
        import('@/composables/useAccounts'),
        import('@/stores/prefetch')
      ])
      
      const acc = useAccounts()
      const pre = usePrefetchStore()

      await animateTask(async () => {
        await acc.initialize()

        await Promise.all([
          pre.prefetchStatisticsOverview(),
          pre.prefetchStatisticsPortfolioLite()
        ])
      }, 0, 100)
    } finally {
      const elapsed = performance.now() - preloaderStartTime
      const MIN_DISPLAY_TIME = 100 // Reduced from 200ms for faster cached loads
      if (elapsed < MIN_DISPLAY_TIME) {
        const remainingTime = MIN_DISPLAY_TIME - elapsed
        await new Promise(resolve => setTimeout(resolve, remainingTime))
      }

      await complete()
      await new Promise(resolve => setTimeout(resolve, 16))
    }
  } else if (name === 'transactions' || name === 'transactions-account') {
    // Check if data is fresh BEFORE showing loading overlay
    const { useTransactionsStore } = await import('@/stores/transactions')
    const t = useTransactionsStore()
    const dataIsFresh = t.isFresh()

    if (dataIsFresh) {
      // Data already loaded from prefetch - skip loading overlay entirely
      loadingStore.setProgress(100)
      loadingStore.finishInitial()
    } else {
      // Data not fresh - show loading overlay and fetch
      loadingStore.beginInitial(100, 'Loading transactions')
      try {
        await animateTask(async () => {
          // Parallelize dynamic imports
          const [{ useAccounts }, { useBudgetCategories }] = await Promise.all([
            import('@/composables/useAccounts'),
            import('@/composables/useBudgetCategories')
          ])
          const acc = useAccounts()
          await acc.initialize()
          const bc = useBudgetCategories()
          await Promise.all([
            bc.fetchCategories(),
            t.fetchTransactions()
          ])
        })
      } finally {
        await complete()
      }
    }
    void (async () => {
      try {
        const { useTransactionsStore } = await import('@/stores/transactions')
        const t = useTransactionsStore()
        await t.fetchTransactions(undefined, { force: true })
      } catch (error) {
        console.warn('[InitialLoad] Transactions background refresh failed:', error)
      }
    })()
  } else if (name === 'statistics') {
    loadingStore.beginInitial(100, 'Loading statistics')
    try {
      await animateTask(async () => {
        // Parallelize dynamic imports
        const [{ useAccounts }, { useSpending }, { useNetWorthRealtime }] = await Promise.all([
          import('@/composables/useAccounts'),
          import('@/composables/useSpending'),
          import('@/composables/useNetWorthRealtime')
        ])
        const acc = useAccounts()
        await acc.initialize()
        const sp = useSpending()
        await sp.initializeSpending()

        // Preload monthly overview series for current month
        const { buildMonthlyOverviewSeries } = useNetWorthRealtime()
        const today = new Date()
        const year = today.getFullYear()
        const month = today.getMonth()
        await buildMonthlyOverviewSeries(year, month)
      })
    } finally {
      await complete()
    }
    void (async () => {
      try {
        // Background: Warm 1Y series for net worth tab
        const { useNetWorthRealtime } = await import('@/composables/useNetWorthRealtime')
        const { buildSeries } = useNetWorthRealtime()
        await buildSeries('1Y')
      } catch (error) {
        console.warn('[InitialLoad] Statistics realtime warm failed:', error)
      }
      try {
        const { usePortfolioMetrics } = await import('@/composables/usePortfolioMetrics')
        const portfolio = usePortfolioMetrics()
        await portfolio.compute()
      } catch (error) {
        console.warn('[InitialLoad] Statistics portfolio refresh failed:', error)
      }
    })()
  } else {
    loadingStore.beginInitial(100, 'Preparing')
    try {
      await animateTask(async () => {
        const { useAccounts } = await import('@/composables/useAccounts')
        const acc = useAccounts()
        await acc.initialize()
      })
    } finally {
      await complete()
    }
  }
}

// Start initial loader only when authenticated (prefetch already started earlier)
watch(isAuthenticated, async (v) => {
  if (v) {
    // CRITICAL: Set isInitialLoading IMMEDIATELY to block Dashboard during entire auth flow
    // This must happen BEFORE any async work (loadUserSidebarRange, snapshot checks, etc.)
    loadingStore.resetInitial()
    loadingStore.beginInitial(100, 'Loading')
    
    // Reset initial load flag for new session
    isInitialLoad = true
    
    // Check if this is a fresh login (after logout) or just a tab reopen
    const justLoggedOut = sessionStorage.getItem('finzen.just-logged-out') === '1'

    if (justLoggedOut) {
      // Clear any stale caches from previous session
      // This handles edge case where logout cleanup runs but background requests repopulate cache
      try {
        localStorage.removeItem('finzen.realtime.cache.v1')
        
        // Clear dashboard cashflow cache and statistics overview month transaction cache
        const keysToRemove: string[] = []
        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i)
          if (key && (key.startsWith('dashboard_cashflow_') || key.startsWith('overview_month_txs_'))) {
            keysToRemove.push(key)
          }
        }
        keysToRemove.forEach(key => localStorage.removeItem(key))
        
        sessionStorage.removeItem('finzen.just-logged-out')
        const { useRealtimeStore } = await import('@/stores/realtime')
        const realtimeStore = useRealtimeStore()
        realtimeStore.invalidateCache() // Clear in-memory Maps too
      } catch {}
    }
    // Skip dashboard loading if password reset is required
    // This prevents "Loading dashboard" flash when Tab B opens reset link while Tab A is on login
    if (!auth.passwordResetRequired) {
      // CRITICAL: Load user's Supabase preference BEFORE preloading dashboard data
      // This ensures we preload the correct timeframe (not just localStorage default)
      // On new devices, localStorage is empty but Supabase has user's saved preference
      await loadUserSidebarRange()
      
      const name = String(route.name || '')
      
      // If currently on login/register, determine target and run navigation + loading in parallel
      if (name === 'login' || name === 'register') {
        try {
          const targetPath = sanitizeRedirect(route.query?.redirect) || '/'
          // Resolve target route name from path
          const resolved = router.resolve(targetPath)
          const targetRouteName = String(resolved.name || 'dashboard')
          
          // Start redirect WITHOUT awaiting (parallel execution)
          void router.replace(targetPath)
          
          // Load data for the target route while navigation happens
          await runInitialLoadForRoute(targetRouteName)
        } catch (err) {
          console.warn('[InitialLoad] Parallel navigation failed:', err)
          // Fallback: just load for current route
          await runInitialLoadForRoute()
        }
      } else {
        // Already on the correct route, just load data
        await runInitialLoadForRoute()
      }

      // Mark initial load as complete so the watcher can run on future changes
      isInitialLoad = false

      // Trigger sidebar change computation AFTER preload completes
      // This ensures recomputeChange() uses the cached data we just preloaded
      // rather than fetching from scratch (which would take 1.4s)
      await recomputeChange()
      
      // Run background prefetches (non-blocking) - runs on both fresh login and tab reopen
      // This ensures Statistics page has cached data ready
      // Skip if already on Statistics page (it loads its own data)
      if (route.name !== 'statistics') {
        void (async () => {
          try {
            const pre = usePrefetchStore()
            await pre.prefetchStatisticsOverview()
            await pre.prefetchStatisticsPortfolioLite()
          } catch (error) {
            console.warn('[InitialLoad] Background prefetch failed:', error)
          }
        })()
      }
    }
    // Prefetch already started in earlier watch block (Option 3: Early prefetch)
  } else {
    // User logged out - reset initial load flag for next session
    isInitialLoad = true
  }
}, { immediate: true })

// Watch for password reset completion to trigger initial load
// When password reset completes (passwordResetRequired changes from true to false),
// the isAuthenticated watcher above won't fire (user was already authenticated)
// This watcher ensures runInitialLoadForRoute executes after reset completion
watch(() => auth.passwordResetRequired, async (required) => {
  // When password reset completes, run initial load if authenticated and not yet completed
  if (!required && isAuthenticated.value && !loadingStore.hasCompletedInitial) {
    await runInitialLoadForRoute()
  }
})

// Watch for password reset requirement to navigate to reset page
// This handles the race condition where Tab A becomes authenticated before Tab B sets the flag
// Without this, Tab A could navigate to dashboard before the flag is set, then get stuck
// showing dashboard content without sidebar
watch(() => auth.passwordResetRequired, (required) => {
  // If password reset becomes required and we're NOT already on the reset page, navigate there
  if (required && route.path !== '/auth/reset') {
    router.replace('/auth/reset')
  }
}, { flush: 'sync' })
</script>

<style>
/* Global styles are imported in main.css */

/* Prevent page scrolling - constrain app to viewport */
html {
  height: 100%;
  overflow: hidden !important;
}

body {
  height: 100%;
  overflow: hidden !important;
  position: fixed;
  width: 100%;
}

/* InitialLoader fade transition - only fade out, not in */
.fade-loader-enter-active {
  /* No transition on enter - appear instantly */
  transition: none;
}
.fade-loader-enter-from {
  opacity: 1;
}
.fade-loader-leave-active {
  transition: opacity 200ms ease-out;
}
.fade-loader-leave-to {
  opacity: 0;
}

/* Page shadow casting onto sidebar - only visible on left edge */
.shadow-page-left {
  box-shadow: 0 0 13.5px 0 rgba(0, 0, 0, 0.09);
}

/* Sidebar expand transition - delay content fade-in to prevent text wrapping */
.fade-expand-enter-active {
  transition: opacity 80ms ease-in 30ms;
}
.fade-expand-enter-from {
  opacity: 0;
}
.fade-expand-enter-to {
  opacity: 1;
}
.fade-expand-leave-active {
  transition: opacity 100ms ease-out;
}
.fade-expand-leave-from {
  opacity: 1;
}
.fade-expand-leave-to {
  opacity: 0;
}

/* Mini sidebar transitions (mobile/tablet) */
.mini-sidebar-enter-active,
.mini-sidebar-leave-active {
  transition: transform 250ms ease-out;
}
.mini-sidebar-enter-from {
  transform: translateX(-100%);
}
.mini-sidebar-enter-to {
  transform: translateX(0);
}
.mini-sidebar-leave-from {
  transform: translateX(0);
}
.mini-sidebar-leave-to {
  transform: translateX(-100%);
}

/* Mini sidebar overlay transitions */
.sidebar-overlay-enter-active,
.sidebar-overlay-leave-active {
  transition: opacity 250ms ease-out;
}
.sidebar-overlay-enter-from,
.sidebar-overlay-leave-to {
  opacity: 0;
}
.sidebar-overlay-enter-to,
.sidebar-overlay-leave-from {
  opacity: 1;
}
</style> 
