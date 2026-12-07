<template>
  <div class="p-8 pb-16 max-[699px]:px-4 max-[549px]:px-4 max-[549px]:pt-4 max-[549px]:pb-16">
    <h1 class="text-2xl font-bold mb-2 text-content-primary font-montserrat">Settings</h1>
    <p class="text-content-secondary mb-8 font-montserrat">Manage your account preferences</p>

    <!-- Settings Layout: Sidebar + Content -->
    <div class="flex flex-col max-[654px]:flex-col min-[655px]:flex-row gap-6">
      <!-- Left Sidebar Menu -->
      <aside class="max-[654px]:w-full min-[655px]:w-64 flex-shrink-0">
        <div class="card max-[654px]:relative">
          <nav 
            ref="settingsNav"
            @scroll="updateScrollState"
            class="max-[654px]:p-2 min-[655px]:p-2 max-[654px]:overflow-x-auto max-[654px]:scroll-smooth max-[654px]:scrollbar-hide"
          >
            <!-- Scrollable content wrapper -->
            <div class="max-[654px]:flex max-[654px]:flex-row max-[654px]:gap-2 min-[655px]:flex-col">
            <button
              @click="setActiveSection('general', $event)"
              :class="[
                'font-montserrat font-semibold text-sm transition-colors rounded-lg',
                'max-[654px]:px-4 max-[654px]:py-2 max-[654px]:flex-shrink-0 max-[654px]:whitespace-nowrap',
                'min-[655px]:w-full min-[655px]:text-left min-[655px]:px-4 min-[655px]:py-3',
                activeSection === 'general'
                  ? 'bg-surface-tertiary text-content-primary'
                  : 'text-content-secondary hover:bg-surface-tertiary'
              ]"
            >
              General
            </button>
            <button
              @click="setActiveSection('security', $event)"
              :class="[
                'font-montserrat font-semibold text-sm transition-colors rounded-lg',
                'max-[654px]:px-4 max-[654px]:py-2 max-[654px]:flex-shrink-0 max-[654px]:whitespace-nowrap',
                'min-[655px]:w-full min-[655px]:text-left min-[655px]:px-4 min-[655px]:py-3 min-[655px]:mt-1',
                activeSection === 'security'
                  ? 'bg-surface-tertiary text-content-primary'
                  : 'text-content-secondary hover:bg-surface-tertiary'
              ]"
            >
              Security
            </button>
            <button
              @click="setActiveSection('account', $event)"
              :class="[
                'font-montserrat font-semibold text-sm transition-colors rounded-lg',
                'max-[654px]:px-4 max-[654px]:py-2 max-[654px]:flex-shrink-0 max-[654px]:whitespace-nowrap',
                'min-[655px]:w-full min-[655px]:text-left min-[655px]:px-4 min-[655px]:py-3 min-[655px]:mt-1',
                activeSection === 'account'
                  ? 'bg-surface-tertiary text-content-primary'
                  : 'text-content-secondary hover:bg-surface-tertiary'
              ]"
            >
              Account
            </button>
            <button
              @click="setActiveSection('advanced', $event)"
              :class="[
                'font-montserrat font-semibold text-sm transition-colors rounded-lg',
                'max-[654px]:px-4 max-[654px]:py-2 max-[654px]:flex-shrink-0 max-[654px]:whitespace-nowrap',
                'min-[655px]:w-full min-[655px]:text-left min-[655px]:px-4 min-[655px]:py-3 min-[655px]:mt-1',
                activeSection === 'advanced'
                  ? 'bg-surface-tertiary text-content-primary'
                  : 'text-content-secondary hover:bg-surface-tertiary'
              ]"
            >
              Advanced
            </button>
            <button
              @click="setActiveSection('legal', $event)"
              :class="[
                'font-montserrat font-semibold text-sm transition-colors rounded-lg',
                'max-[654px]:px-4 max-[654px]:py-2 max-[654px]:flex-shrink-0 max-[654px]:whitespace-nowrap',
                'min-[655px]:w-full min-[655px]:text-left min-[655px]:px-4 min-[655px]:py-3 min-[655px]:mt-1',
                activeSection === 'legal'
                  ? 'bg-surface-tertiary text-content-primary'
                  : 'text-content-secondary hover:bg-surface-tertiary'
              ]"
            >
              Legal
            </button>
            </div>
          </nav>
          
          <!-- Left fade gradient - fixed to card viewport -->
          <div 
            v-if="showLeftFade"
            class="max-[654px]:absolute max-[654px]:inset-y-0 max-[654px]:pointer-events-none max-[654px]:z-20 max-[654px]:transition-opacity max-[654px]:duration-300"
            :style="{
              willChange: 'opacity',
              left: '-1px',
              width: 'calc(3rem + 2px)',
              background: 'linear-gradient(to right, rgb(var(--color-surface-secondary)) 0%, transparent 100%)'
            }"
          ></div>
          <!-- Right fade gradient - fixed to card viewport -->
          <div 
            v-if="showRightFade"
            class="max-[654px]:absolute max-[654px]:inset-y-0 max-[654px]:pointer-events-none max-[654px]:z-20 max-[654px]:transition-opacity max-[654px]:duration-300"
            :style="{
              willChange: 'opacity',
              right: '-1px',
              width: 'calc(3rem + 2px)',
              background: 'linear-gradient(to left, rgb(var(--color-surface-secondary)) 0%, transparent 100%)'
            }"
          ></div>
        </div>
      </aside>

      <!-- Right Content Area -->
      <div class="flex-1 min-w-0">
        <!-- General Section -->
        <div v-if="activeSection === 'general'" class="space-y-6">
          <!-- Signed In As -->
          <div class="card p-6">
            <h2 class="text-lg font-semibold text-content-primary mb-4 font-montserrat">Signed in as</h2>
            <p class="text-sm text-content-secondary mb-4 font-montserrat">
              {{ auth.user?.email }}
            </p>
            
            <button 
              class="sign-out-button font-montserrat font-semibold px-4 py-2 rounded-lg transition-all duration-300" 
              @click="handleSignOut"
              :disabled="updating || deleting"
            >
              {{ updating ? 'Signing out...' : 'Sign Out' }}
            </button>
          </div>

          <!-- Appearance Settings -->
          <div class="card p-6">
            <h2 class="text-lg font-semibold text-content-primary mb-4 font-montserrat">Appearance</h2>
            <p class="text-sm text-content-secondary mb-4 font-montserrat">
              Choose how Finzen looks.
            </p>
            <div class="max-w-md">
              <label class="block text-sm font-medium text-content-primary mb-2 font-montserrat">Theme</label>
              <ThemeToggle />
            </div>
          </div>

          <!-- Primary Currency Setting -->
          <div class="card p-6">
            <h2 class="text-lg font-semibold text-content-primary mb-4 font-montserrat">Primary Currency</h2>
            <p class="text-sm text-content-secondary mb-4 font-montserrat">
              Your primary currency affects how all balances and totals are displayed throughout the app. This can only be changed during initial setup.
            </p>

            <div class="max-w-xs">
              <label class="block text-sm font-medium text-content-primary mb-2 font-montserrat">
                Primary Currency
              </label>
              
              <!-- Read-only Currency Display -->
              <div v-if="selectedCurrency" class="p-3 bg-gray-50 dark:bg-gray-800/50 rounded-lg border border-gray-200 dark:border-gray-700">
                <div class="flex justify-between items-center">
                  <div class="font-montserrat font-semibold text-content-primary">
                    {{ selectedCurrencyDisplay?.name || selectedCurrency }} ({{ selectedCurrency }})
                  </div>
                  <div class="text-sm font-montserrat font-normal text-content-secondary">
                    {{ formatExampleAmount }}
                  </div>
                </div>
              </div>
              
              <div v-else class="p-3 bg-gray-50 dark:bg-gray-800/50 rounded-lg border border-gray-200 dark:border-gray-700">
                <div class="text-sm text-content-secondary font-montserrat">
                  No primary currency set
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- Security Section -->
        <div v-if="activeSection === 'security'" class="space-y-6">
          <!-- Change Password -->
          <div class="card p-6">
            <h2 class="text-lg font-semibold text-content-primary mb-4 font-montserrat">Change Password</h2>
            <p class="text-sm text-content-secondary mb-4 font-montserrat">
              Update your password to keep your account secure.
            </p>

            <form @submit.prevent="handleChangePassword" class="space-y-4 max-w-md">
              <div>
                <label class="block text-sm font-medium text-content-primary mb-1 font-montserrat">
                  Current Password
                </label>
                <input
                  type="password"
                  v-model="currentPassword"
                  class="input w-full"
                  placeholder="Enter current password"
                  :disabled="changingPassword"
                  required
                />
              </div>

              <div>
                <label class="block text-sm font-medium text-content-primary mb-1 font-montserrat">
                  New Password
                </label>
                <input
                  type="password"
                  v-model="newPassword"
                  class="input w-full"
                  placeholder="Enter new password"
                  :disabled="changingPassword"
                  required
                  minlength="6"
                />
                <p class="text-xs text-content-muted mt-1 font-montserrat">Password must be at least 6 characters</p>
              </div>

              <div>
                <label class="block text-sm font-medium text-content-primary mb-1 font-montserrat">
                  Confirm New Password
                </label>
                <input
                  type="password"
                  v-model="confirmNewPassword"
                  class="input w-full"
                  placeholder="Confirm new password"
                  :disabled="changingPassword"
                  required
                />
              </div>

              <div v-if="passwordChangeError" class="text-red-500 text-sm font-montserrat">
                {{ passwordChangeError }}
              </div>

              <div v-if="passwordChangeSuccess" class="text-green-600 text-sm font-montserrat">
                Password changed successfully!
              </div>

              <button
                type="submit"
                class="btn btn-primary font-montserrat"
                :disabled="changingPassword || !currentPassword || !newPassword || !confirmNewPassword"
              >
                {{ changingPassword ? 'Changing Password...' : 'Change Password' }}
              </button>
            </form>
          </div>

          <!-- Active Sessions -->
          <div class="card p-6">
            <h2 class="text-lg font-semibold text-content-primary mb-6 font-montserrat">Active Sessions</h2>
            <p class="text-sm text-content-secondary mb-8 font-montserrat">
              You currently have
              <span v-if="isLoadingSessionCount" class="inline-block w-5 h-5 border-2 border-blue-600 border-t-transparent rounded-full animate-spin align-middle"></span>
              <span v-else class="text-base font-bold text-content-primary">{{ sessionCount }}</span>
              active session{{ isLoadingSessionCount || sessionCount !== 1 ? 's' : '' }}.
            </p>

            <button
              @click="handleSignOutEverywhere"
              class="btn btn-danger font-montserrat flex items-center gap-2 mt-6"
              :disabled="isSigningOut"
            >
              <span>🔒</span>
              <span>{{ isSigningOut ? 'Signing out...' : 'Sign out everywhere' }}</span>
            </button>

            <div v-if="signOutError" class="mt-4 p-3 bg-danger-100 dark:bg-danger-900/20 rounded-lg border border-danger-300 dark:border-danger-700">
              <p class="text-danger-700 dark:text-danger-400 text-sm font-montserrat">{{ signOutError }}</p>
            </div>
          </div>
        </div>

        <!-- Account Section -->
        <div v-if="activeSection === 'account'" class="space-y-6">
          <!-- Account Information -->
          <div class="card p-6">
            <h2 class="text-lg font-semibold text-content-primary mb-4 font-montserrat">Account Information</h2>

            <div class="space-y-4">
              <div>
                <label class="block text-sm font-medium text-content-primary mb-1 font-montserrat">Email</label>
                <input
                  type="email"
                  :value="auth.user?.email"
                  class="input w-full max-w-md"
                  disabled
                />
                <p class="text-xs text-content-muted mt-1 font-montserrat">Email cannot be changed</p>
              </div>

              <div>
                <label class="block text-sm font-medium text-content-primary mb-1 font-montserrat">Account Created</label>
                <input 
                  type="text" 
                  :value="formatDate(auth.user?.created_at)" 
                  class="input w-full max-w-md" 
                  disabled
                />
              </div>
            </div>
          </div>

          <!-- Email Preferences -->
          <div class="card p-6">
            <h2 class="text-lg font-semibold text-content-primary mb-4 font-montserrat">Email Preferences</h2>
            <p class="text-sm text-content-secondary mb-4 font-montserrat">
              Get tips, discounts, and product updates.
            </p>

            <div class="flex items-center justify-between max-w-md">
              <div class="flex-1">
                <label class="block text-sm font-medium text-content-primary mb-1 font-montserrat">
                  Receive marketing emails
                </label>
                <p class="text-xs text-content-muted font-montserrat">
                  {{ marketingOptIn ? 'You\'re subscribed to marketing emails' : 'You\'re not subscribed to marketing emails' }}
                </p>
              </div>
              <label class="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  v-model="marketingOptIn"
                  @change="handleMarketingOptInChange"
                  class="sr-only peer"
                  :disabled="updatingMarketingOptIn"
                />
                <div class="w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-primary-300 dark:peer-focus:ring-primary-800 rounded-full peer dark:bg-gray-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all dark:border-gray-600 peer-checked:bg-primary-600"></div>
              </label>
            </div>

            <div v-if="marketingOptInError" class="mt-4 p-3 bg-danger-100 dark:bg-danger-900/20 rounded-lg border border-danger-300 dark:border-danger-700">
              <p class="text-danger-700 dark:text-danger-400 text-sm font-montserrat">{{ marketingOptInError }}</p>
            </div>
            <div v-if="marketingOptInSuccess" class="mt-4 p-3 bg-green-100 dark:bg-green-900/20 rounded-lg border border-green-300 dark:border-green-700">
              <p class="text-green-700 dark:text-green-400 text-sm font-montserrat">Email preferences updated successfully!</p>
            </div>
          </div>

          <!-- Danger Zone -->
          <div class="card p-6 border-red-200 dark:border-red-800">
            <h2 class="text-lg font-semibold text-red-800 dark:text-red-400 mb-4 font-montserrat">Danger Zone</h2>
            <p class="text-sm text-content-secondary mb-4 font-montserrat">
              These actions are permanent and cannot be undone.
            </p>
            
            <div class="flex items-center gap-3 flex-wrap">
              <button
                class="btn font-montserrat text-white"
                :class="resetting ? 'bg-orange-500 cursor-not-allowed' : 'bg-orange-600 hover:bg-orange-700 focus:ring-orange-500'"
                @click="handleStartOver"
                :disabled="updating || deleting || resetting"
              >
                {{ resetting ? 'Resetting…' : 'Start Over' }}
              </button>

              <button
                class="btn btn-danger font-montserrat"
                @click="handleDeleteAccount"
                :disabled="updating || deleting || resetting"
              >
                {{ deleting ? 'Deleting…' : 'Delete Account' }}
              </button>
            </div>

            <p v-if="deleteError" class="text-red-600 dark:text-red-400 text-sm mt-3 font-montserrat">{{ deleteError }}</p>
            <p v-if="resetError" class="text-red-600 dark:text-red-400 text-sm mt-3 font-montserrat">{{ resetError }}</p>
          </div>
        </div>

        <!-- Legal Section -->
        <div v-if="activeSection === 'legal'" class="space-y-6">
          <div class="card p-6">
            <h2 class="text-lg font-semibold text-content-primary mb-4 font-montserrat">Legal Documents</h2>
            <p class="text-sm text-content-secondary mb-6 font-montserrat">
              Review our legal documents and policies.
            </p>
            
            <div class="space-y-2">
              <button
                v-for="doc in legalDocuments"
                :key="doc.type"
                @click="openLegalDocument(doc.type)"
                class="w-full px-4 py-3 text-left text-sm font-montserrat font-medium text-content-primary hover:bg-surface-tertiary rounded-lg transition-colors flex items-center justify-between border border-black/10 dark:border-white/10">
                <span>{{ doc.title }}</span>
                <svg class="w-4 h-4 text-content-secondary" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7" />
                </svg>
              </button>
            </div>
          </div>
        </div>

        <!-- Advanced Section -->
        <div v-if="activeSection === 'advanced'" class="space-y-6">
          <!-- API Connection Status -->
          <div class="card p-6">
            <h2 class="text-lg font-semibold text-content-primary mb-4 font-montserrat">API Connection Status</h2>
            <p class="text-sm text-content-secondary mb-4 font-montserrat">
              Monitor the status of price data connections for each asset class.
            </p>
            
            <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              <!-- Crypto Status -->
              <div class="border rounded-lg p-4" :class="{
                'border-green-300 dark:border-green-700 bg-green-50 dark:bg-green-900/20': connectionStatus.crypto.status === 'connected',
                'border-yellow-300 dark:border-yellow-700 bg-yellow-50 dark:bg-yellow-900/20': connectionStatus.crypto.status === 'warning',
                'border-red-300 dark:border-red-700 bg-red-50 dark:bg-red-900/20': connectionStatus.crypto.status === 'error',
                'border-gray-300 dark:border-gray-700 bg-gray-50 dark:bg-gray-900/20': connectionStatus.crypto.status === 'not_tracking'
              }">
                <div class="flex items-center gap-2 mb-2">
                  <div class="w-3 h-3 rounded-full" :class="{
                    'bg-green-500': connectionStatus.crypto.status === 'connected',
                    'bg-yellow-500': connectionStatus.crypto.status === 'warning',
                    'bg-red-500': connectionStatus.crypto.status === 'error',
                    'bg-gray-400': connectionStatus.crypto.status === 'not_tracking'
                  }"></div>
                  <h3 class="font-semibold text-sm text-content-primary font-montserrat">Crypto</h3>
                </div>
                <p class="text-xs text-content-secondary font-montserrat">
                  {{ connectionStatus.crypto.message }}
                </p>
                <div class="text-xs text-content-muted mt-1 space-y-0.5 font-montserrat">
                  <p v-if="connectionTimestamps.crypto.latestPrice">
                    {{ formatTimeSince(connectionTimestamps.crypto.latestPrice) }} - latest price
                  </p>
                  <p v-if="connectionTimestamps.crypto.lastChecked">
                    {{ formatTimeSince(connectionTimestamps.crypto.lastChecked) }} - last checked
                  </p>
                </div>
              </div>

              <!-- Stocks/ETFs Status -->
              <div class="border rounded-lg p-4" :class="{
                'border-green-300 dark:border-green-700 bg-green-50 dark:bg-green-900/20': connectionStatus.stocks.status === 'connected',
                'border-yellow-300 dark:border-yellow-700 bg-yellow-50 dark:bg-yellow-900/20': connectionStatus.stocks.status === 'warning',
                'border-red-300 dark:border-red-700 bg-red-50 dark:bg-red-900/20': connectionStatus.stocks.status === 'error',
                'border-gray-300 dark:border-gray-700 bg-gray-50 dark:bg-gray-900/20': connectionStatus.stocks.status === 'not_tracking'
              }">
                <div class="flex items-center gap-2 mb-2">
                  <div class="w-3 h-3 rounded-full" :class="{
                    'bg-green-500': connectionStatus.stocks.status === 'connected',
                    'bg-yellow-500': connectionStatus.stocks.status === 'warning',
                    'bg-red-500': connectionStatus.stocks.status === 'error',
                    'bg-gray-400': connectionStatus.stocks.status === 'not_tracking'
                  }"></div>
                  <h3 class="font-semibold text-sm text-content-primary font-montserrat">Stocks/ETFs</h3>
                </div>
                <p class="text-xs text-content-secondary font-montserrat">
                  {{ connectionStatus.stocks.message }}
                </p>
                <div class="text-xs text-content-muted mt-1 space-y-0.5 font-montserrat">
                  <p v-if="connectionTimestamps.stocks.latestPrice">
                    {{ formatTimeSince(connectionTimestamps.stocks.latestPrice) }} - latest price
                  </p>
                  <p v-if="connectionTimestamps.stocks.lastChecked">
                    {{ formatTimeSince(connectionTimestamps.stocks.lastChecked) }} - last checked
                  </p>
                </div>
              </div>

              <!-- Commodities Status -->
              <div class="border rounded-lg p-4" :class="{
                'border-green-300 dark:border-green-700 bg-green-50 dark:bg-green-900/20': connectionStatus.commodities.status === 'connected',
                'border-yellow-300 dark:border-yellow-700 bg-yellow-50 dark:bg-yellow-900/20': connectionStatus.commodities.status === 'warning',
                'border-red-300 dark:border-red-700 bg-red-50 dark:bg-red-900/20': connectionStatus.commodities.status === 'error',
                'border-gray-300 dark:border-gray-700 bg-gray-50 dark:bg-gray-900/20': connectionStatus.commodities.status === 'not_tracking'
              }">
                <div class="flex items-center gap-2 mb-2">
                  <div class="w-3 h-3 rounded-full" :class="{
                    'bg-green-500': connectionStatus.commodities.status === 'connected',
                    'bg-yellow-500': connectionStatus.commodities.status === 'warning',
                    'bg-red-500': connectionStatus.commodities.status === 'error',
                    'bg-gray-400': connectionStatus.commodities.status === 'not_tracking'
                  }"></div>
                  <h3 class="font-semibold text-sm text-content-primary font-montserrat">Commodities</h3>
                </div>
                <p class="text-xs text-content-secondary font-montserrat">
                  {{ connectionStatus.commodities.message }}
                </p>
                <div class="text-xs text-content-muted mt-1 space-y-0.5 font-montserrat">
                  <p v-if="connectionTimestamps.commodities.latestPrice">
                    {{ formatTimeSince(connectionTimestamps.commodities.latestPrice) }} - latest price
                  </p>
                  <p v-if="connectionTimestamps.commodities.lastChecked">
                    {{ formatTimeSince(connectionTimestamps.commodities.lastChecked) }} - last checked
                  </p>
                </div>
              </div>

              <!-- Forex Status -->
              <div class="border rounded-lg p-4" :class="{
                'border-green-300 dark:border-green-700 bg-green-50 dark:bg-green-900/20': connectionStatus.forex.status === 'connected',
                'border-yellow-300 dark:border-yellow-700 bg-yellow-50 dark:bg-yellow-900/20': connectionStatus.forex.status === 'warning',
                'border-red-300 dark:border-red-700 bg-red-50 dark:bg-red-900/20': connectionStatus.forex.status === 'error',
                'border-gray-300 dark:border-gray-700 bg-gray-50 dark:bg-gray-900/20': connectionStatus.forex.status === 'not_tracking'
              }">
                <div class="flex items-center gap-2 mb-2">
                  <div class="w-3 h-3 rounded-full" :class="{
                    'bg-green-500': connectionStatus.forex.status === 'connected',
                    'bg-yellow-500': connectionStatus.forex.status === 'warning',
                    'bg-red-500': connectionStatus.forex.status === 'error',
                    'bg-gray-400': connectionStatus.forex.status === 'not_tracking'
                  }"></div>
                  <h3 class="font-semibold text-sm text-content-primary font-montserrat">Forex</h3>
                </div>
                <p class="text-xs text-content-secondary font-montserrat">
                  {{ connectionStatus.forex.message }}
                </p>
                <div class="text-xs text-content-muted mt-1 space-y-0.5 font-montserrat">
                  <p v-if="connectionTimestamps.forex.latestPrice">
                    {{ formatTimeSince(connectionTimestamps.forex.latestPrice) }} - latest price
                  </p>
                  <p v-if="connectionTimestamps.forex.lastChecked">
                    {{ formatTimeSince(connectionTimestamps.forex.lastChecked) }} - last checked
                  </p>
                </div>
              </div>
            </div>
          </div>

          <!-- Data Integrity Check (admin only) -->
          <div v-if="isAdmin" class="card p-6">
            <h2 class="text-lg font-semibold text-content-primary mb-4 font-montserrat">Data Integrity</h2>
            <p class="text-sm text-content-secondary mb-4 font-montserrat">
              Verify that your account balances match the calculated values from your transactions. 
              This tool recalculates all balances from scratch and fixes any discrepancies found.
            </p>
            
            <div class="space-y-4">
              <div class="bg-yellow-50 dark:bg-yellow-900/20 border border-yellow-200 dark:border-yellow-800 rounded-lg p-4">
                <p class="text-sm text-yellow-800 dark:text-yellow-200 font-montserrat">
                  <strong>When to use:</strong> If you notice account balances seem incorrect, or after importing data.
                </p>
                <p class="text-sm text-yellow-800 dark:text-yellow-200 mt-2 font-montserrat">
                  <strong>Note:</strong> This process may take a few seconds if you have many transactions. 
                  Please don't close the page while it's running.
                </p>
              </div>

              <div class="flex items-center gap-3">
                <button
                  class="btn btn-primary font-montserrat"
                  @click="runDataIntegrityCheck"
                  :disabled="checkingIntegrity || integrityCooldown > 0"
                >
                  <span v-if="checkingIntegrity">Checking...</span>
                  <span v-else-if="integrityCooldown > 0">
                    Available in {{ formatCooldown(integrityCooldown) }}
                  </span>
                  <span v-else>Check Data Integrity</span>
                </button>
                
                <button
                  v-if="checkingIntegrity"
                  class="btn btn-secondary font-montserrat"
                  @click="cancelDataIntegrityCheck"
                >
                  Cancel
                </button>
              </div>

              <div v-if="integrityResult" class="mt-4">
                <div v-if="integrityResult.issues.length === 0" class="bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 rounded-lg p-4">
                  <p class="text-sm text-green-800 dark:text-green-200 font-montserrat font-semibold">
                    ✓ All account balances are correct!
                  </p>
                </div>
                <div v-else class="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg p-4">
                  <p class="text-sm text-red-800 dark:text-red-200 font-montserrat font-semibold mb-2">
                    Found {{ integrityResult.issues.length }} account(s) with discrepancies:
                  </p>
                  <ul class="list-disc list-inside space-y-1 text-sm text-red-700 dark:text-red-300 font-montserrat">
                    <li v-for="issue in integrityResult.issues" :key="issue.account.id">
                      {{ issue.account.name }}: Expected {{ formatNumber(issue.expected) }}, 
                      found {{ formatNumber(issue.actual) }} 
                      (difference: {{ formatNumber(issue.difference) }})
                    </li>
                  </ul>
                  <p class="text-sm text-red-800 dark:text-red-200 mt-3 font-montserrat">
                    These have been automatically corrected.
                  </p>
                </div>
              </div>

              <div v-if="integrityError" class="text-red-600 dark:text-red-400 text-sm mt-2 font-montserrat">
                {{ integrityError }}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Start Over Confirmation Modal -->
    <div
      v-if="showResetModal"
      class="fixed inset-0 z-50 flex items-center justify-center"
      role="dialog"
      aria-modal="true"
    >
      <div class="absolute inset-0 bg-black bg-opacity-50 dark:bg-opacity-70" @click="closeResetModal"></div>
      <div class="relative bg-surface-primary rounded-lg shadow-xl max-w-md w-full mx-4 p-6 card">
        <h3 class="text-lg font-semibold text-orange-700 dark:text-orange-400 mb-2 font-montserrat">Confirm Start Over</h3>
        <p class="text-sm text-content-primary mb-4 font-montserrat">
          This will permanently delete all your data (accounts, transactions, budget, tags, achievements) but keep your account. This action cannot be undone.
        </p>
        <div class="mb-3">
          <label class="block text-sm font-medium text-content-primary mb-1 font-montserrat">Email</label>
          <input type="email" :value="auth.user?.email || ''" class="input w-full" disabled />
        </div>
        <form @submit.prevent="confirmStartOver">
          <div class="mb-1">
            <label class="block text-sm font-medium text-content-primary mb-1 font-montserrat">Enter your password to confirm</label>
            <input
              type="password"
              v-model="resetConfirmPassword"
              class="input w-full"
              placeholder="Password"
              :disabled="confirmingReset || resetting"
            />
          </div>
        </form>
        <p v-if="resetConfirmError" class="text-red-600 dark:text-red-400 text-sm mt-2 font-montserrat">{{ resetConfirmError }}</p>
        <div class="mt-5 flex justify-end gap-3">
          <button class="btn btn-secondary font-montserrat" @click="closeResetModal" :disabled="confirmingReset || resetting">Cancel</button>
          <button 
            class="btn font-montserrat text-white"
            :class="resetting ? 'bg-orange-500 cursor-not-allowed' : 'bg-orange-600 hover:bg-orange-700 focus:ring-orange-500'"
            @click="confirmStartOver" 
            :disabled="confirmingReset || resetting || !resetConfirmPassword"
          >
            {{ (confirmingReset || resetting) ? 'Resetting…' : 'Confirm Start Over' }}
          </button>
        </div>
      </div>
    </div>

    <!-- Password Confirmation Modal -->
    <div
      v-if="showDeleteModal"
      class="fixed inset-0 z-50 flex items-center justify-center"
      role="dialog"
      aria-modal="true"
    >
      <div class="absolute inset-0 bg-black bg-opacity-50 dark:bg-opacity-70" @click="closeDeleteModal"></div>
      <div class="relative bg-surface-primary rounded-lg shadow-xl max-w-md w-full mx-4 p-6 card">
        <h3 class="text-lg font-semibold text-red-700 dark:text-red-400 mb-2 font-montserrat">Confirm Account Deletion</h3>
        <p class="text-sm text-content-primary mb-4 font-montserrat">
          This will permanently delete your account and all associated data (accounts, transactions, budget, tags). This action cannot be undone.
        </p>
        <div class="mb-3">
          <label class="block text-sm font-medium text-content-primary mb-1 font-montserrat">Email</label>
          <input type="email" :value="auth.user?.email || ''" class="input w-full" disabled />
        </div>
        <form @submit.prevent="confirmDeleteAccount">
          <div class="mb-1">
            <label class="block text-sm font-medium text-content-primary mb-1 font-montserrat">Enter your password to confirm</label>
            <input
              type="password"
              v-model="confirmPassword"
              class="input w-full"
              placeholder="Password"
              :disabled="confirming"
            />
          </div>
        </form>
        <p v-if="confirmError" class="text-red-600 dark:text-red-400 text-sm mt-2 font-montserrat">{{ confirmError }}</p>
        <div class="mt-5 flex justify-end gap-3">
          <button class="btn btn-secondary font-montserrat" @click="closeDeleteModal" :disabled="confirming || deleting">Cancel</button>
          <button class="btn btn-danger font-montserrat" @click="confirmDeleteAccount" :disabled="confirming || deleting || !confirmPassword">
            {{ (confirming || deleting) ? 'Deleting…' : 'Confirm Delete' }}
          </button>
        </div>
      </div>
    </div>

    <!-- Legal Document Modal -->
    <LegalDocumentModal
      v-if="showLegalModal"
      :document-type="currentLegalDoc"
      @close="showLegalModal = false"
    />
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, onUnmounted, watch, computed } from 'vue'
import { useAuthStore } from '@/stores/auth'
import { useAccounts } from '@/composables/useAccounts'
import { supabase } from '@/supabase/client'
import { supabaseRequest } from '@/supabase/request'
import { deleteUserAccount, resetUserData } from '@/services/userDanger'
import { formatDateMedium } from '@/utils/dates'
import { currencyService } from '@/services/currencyService'
import ThemeToggle from '@/components/ThemeToggle.vue'
import LegalDocumentModal from '@/components/LegalDocumentModal.vue'
import { useConfirm } from '@/composables/useConfirm'

// Composables
const auth = useAuthStore()
const { initialize: initializeAccounts } = useAccounts()
const { confirm } = useConfirm()

/**
 * Verifies the user's password without leaving a phantom session behind.
 * The signInWithPassword call creates a new session, so we preserve the original session
 * and restore it immediately after verification, then revoke the verification session.
 * @returns { success: boolean, error?: string }
 */
const verifyPasswordWithoutSession = async (password: string): Promise<{ success: boolean; error?: string }> => {
  if (!auth.user?.email) {
    return { success: false, error: 'User email not found' }
  }

  // Preserve the original session before verification
  const { data: originalSession } = await supabase.auth.getSession()
  const originalAccessToken = originalSession?.session?.access_token
  const originalRefreshToken = originalSession?.session?.refresh_token

  if (!originalAccessToken || !originalRefreshToken) {
    return { success: false, error: 'No active session found' }
  }

  const { data, error } = await supabaseRequest<{ user: any; session: any }>(
    client => client.auth.signInWithPassword({
      email: auth.user!.email!,
      password
    }),
    { context: 'settings.verifyPassword', suppressAuthHandling: true, returnResponse: true }
  )

  if (error) {
    return { success: false, error: 'Incorrect password. Please try again.' }
  }

  // Immediately restore the original session before revoking the verification session
  // This ensures we have a valid session for subsequent operations
  try {
    await supabase.auth.setSession({
      access_token: originalAccessToken,
      refresh_token: originalRefreshToken
    })

    // Now revoke the verification session that was just created
    const verificationAccessToken = data?.session?.access_token
    if (verificationAccessToken) {
      const parts = verificationAccessToken.split('.')
      if (parts.length === 3) {
        const payload = JSON.parse(atob(parts[1]))
        const verificationSessionId = payload.session_id
        if (verificationSessionId) {
          // Use the original session's token to revoke the verification session
          await supabase.functions.invoke('revoke-all-sessions', {
            body: { sessionId: verificationSessionId }
          })
        }
      }
    }
  } catch (err) {
    // If restoration/revocation fails, log but don't fail the verification
    // The original session should still be restored
    console.warn('Failed to restore original session or revoke verification session:', err)
    // Try one more time to restore the original session
    try {
      await supabase.auth.setSession({
        access_token: originalAccessToken,
        refresh_token: originalRefreshToken
      })
    } catch (restoreErr) {
      console.error('Failed to restore original session after error:', restoreErr)
    }
  }

  return { success: true }
}

// State
const updating = ref(false)
const deleting = ref(false)
const selectedCurrency = ref('')

// Currency display state
const fiatCurrencies = ref<Array<{code: string, name: string}>>([])
const selectedCurrencyDisplay = ref<{code: string, name: string} | null>(null)
const deleteError = ref<string | null>(null)
const showDeleteModal = ref(false)
const confirmPassword = ref('')
const confirmError = ref<string | null>(null)
const confirming = ref(false)
const activeSection = ref<'general' | 'security' | 'account' | 'advanced' | 'legal'>('general')

// Start Over state
const resetting = ref(false)
const resetError = ref<string | null>(null)
const showResetModal = ref(false)
const resetConfirmPassword = ref('')
const resetConfirmError = ref<string | null>(null)
const confirmingReset = ref(false)

// Password change state
const currentPassword = ref('')
const newPassword = ref('')
const confirmNewPassword = ref('')
const changingPassword = ref(false)
const passwordChangeError = ref<string | null>(null)
const passwordChangeSuccess = ref(false)

// Active sessions state
const sessionCount = ref<number>(0)
const isLoadingSessionCount = ref(false)
const isSigningOut = ref(false)
const signOutError = ref<string | null>(null)

// Marketing opt-in state
const marketingOptIn = ref(false)
const updatingMarketingOptIn = ref(false)
const marketingOptInError = ref<string | null>(null)
const marketingOptInSuccess = ref(false)

// Admin role (for showing Data Integrity only to admins)
const isAdmin = ref(false)

// Data integrity check state
const checkingIntegrity = ref(false)
const integrityResult = ref<{ issues: Array<{ account: any; expected: number; actual: number; difference: number }> } | null>(null)
const integrityError = ref<string | null>(null)
const integrityCooldown = ref(0) // Cooldown in seconds
let integrityCooldownInterval: number | null = null
const integrityCancelled = ref(false)
let beforeUnloadHandler: ((e: BeforeUnloadEvent) => void) | null = null

// Legal documents state
const showLegalModal = ref(false)
const currentLegalDoc = ref<'privacy' | 'terms' | 'cookies' | 'impressum'>('privacy')
const legalDocuments = [
  { type: 'privacy' as const, title: 'Privacy Policy' },
  { type: 'terms' as const, title: 'Terms of Service' },
  { type: 'cookies' as const, title: 'Cookie & Storage Policy' },
  { type: 'impressum' as const, title: 'Impressum' }
]

const openLegalDocument = (type: 'privacy' | 'terms' | 'cookies' | 'impressum') => {
  currentLegalDoc.value = type
  showLegalModal.value = true
}

// Scroll fade state for mobile menu
const settingsNav = ref<HTMLElement | null>(null)
const showLeftFade = ref(false)
const showRightFade = ref(false)

const updateScrollState = () => {
  if (!settingsNav.value) return

  const { scrollLeft, scrollWidth, clientWidth } = settingsNav.value
  const isScrollable = scrollWidth > clientWidth
  // Use a small threshold (1px) to account for rounding and sub-pixel rendering
  const threshold = 1

  // Show left fade if scrolled right (with threshold)
  showLeftFade.value = isScrollable && scrollLeft > threshold

  // Show right fade if there's more content to scroll (with threshold)
  showRightFade.value = isScrollable && (scrollLeft + clientWidth) < (scrollWidth - threshold)
}

// Helper to scroll button into view and change section
const setActiveSection = (section: typeof activeSection.value, event: MouseEvent) => {
  const button = event.currentTarget as HTMLElement
  if (button && settingsNav.value) {
    const container = settingsNav.value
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
  activeSection.value = section
}

// API Connection Status
interface ConnectionStatus {
  status: 'connected' | 'warning' | 'error' | 'not_tracking'
  message: string
  lastUpdate: string
  lastUpdateTime: number | null
}

const connectionStatus = ref<{
  crypto: ConnectionStatus
  stocks: ConnectionStatus
  commodities: ConnectionStatus
  forex: ConnectionStatus
}>({
  crypto: { status: 'error', message: 'Checking...', lastUpdate: 'Never', lastUpdateTime: null },
  stocks: { status: 'error', message: 'Checking...', lastUpdate: 'Never', lastUpdateTime: null },
  commodities: { status: 'error', message: 'Checking...', lastUpdate: 'Never', lastUpdateTime: null },
  forex: { status: 'error', message: 'Checking...', lastUpdate: 'Never', lastUpdateTime: null }
})

const refreshingConnectionStatus = ref(false)
let connectionStatusInterval: number | null = null
let accountsStoreWatcher: ReturnType<typeof watch> | null = null

// Computed
const userProfile = ref<any>(null)

// Methods
const loadUserProfile = async () => {
  try {
    if (!auth.user?.id) return

    const { data, error } = await supabase
      .from('users')
      .select('*')
      .eq('id', auth.user.id)
      .single()

    if (error) {
      console.error('Error loading user profile:', error)
      return
    }

    userProfile.value = data
    selectedCurrency.value = data.primary_currency || 'USD'
    marketingOptIn.value = data.marketing_opt_in || false
    
    // Set display currency if available
    if (selectedCurrency.value && fiatCurrencies.value.length > 0) {
      const found = fiatCurrencies.value.find(c => c.code === selectedCurrency.value)
      if (found) {
        selectedCurrencyDisplay.value = found
      }
    }
  } catch (err) {
    console.error('Error loading user profile:', err)
  }
}

// Load fiat currencies for display
const loadFiatCurrencies = async () => {
  try {
    const allCurrencies = await currencyService.getSupportedCurrencies()
    // getSupportedCurrencies() already returns only fiat currencies
    fiatCurrencies.value = allCurrencies
    
    // If user has a selected currency, set the display
    if (selectedCurrency.value) {
      const found = fiatCurrencies.value.find(c => c.code === selectedCurrency.value)
      if (found) {
        selectedCurrencyDisplay.value = found
      }
    }
  } catch (error) {
    console.error('Error loading currencies:', error)
  }
}

// Format example amount using Intl.NumberFormat
const formatExampleAmount = computed(() => {
  if (!selectedCurrency.value) return ''
  
  const amount = 1234.56
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: selectedCurrency.value
    }).format(amount)
  } catch {
    // Fallback if currency code is invalid
    return `${selectedCurrency.value} ${amount.toFixed(2)}`
  }
})

// Note: updatePrimaryCurrency removed - currency can only be changed during onboarding

const handleSignOut = async () => {
  updating.value = true
  try {
    // Get current session ID from JWT token to revoke only this session
    const { data: sessionData } = await supabase.auth.getSession()
    if (sessionData?.session?.access_token) {
      // Extract session_id from JWT (decode the payload)
      const token = sessionData.session.access_token
      const parts = token.split('.')
      if (parts.length === 3) {
        const payload = JSON.parse(atob(parts[1]))
        const sessionId = payload.session_id
        if (sessionId) {
          // Revoke only the current session on the server
          await supabase.functions.invoke('revoke-all-sessions', {
            body: { sessionId }
          })
        }
      }
    }
  } catch (err) {
    // Continue signing out even if revocation fails
    console.error('Failed to revoke session:', err)
  }
  await auth.signOut()
  updating.value = false
}

const fetchSessionCount = async () => {
  isLoadingSessionCount.value = true
  try {
    const { data, error } = await supabase.functions.invoke('get-session-count')
    if (error) throw error
    sessionCount.value = data.sessionCount || 0
  } catch (err) {
    console.error('Failed to fetch session count:', err)
    sessionCount.value = 0
  } finally {
    isLoadingSessionCount.value = false
  }
}

const handleSignOutEverywhere = async () => {
  signOutError.value = null
  isSigningOut.value = true
  try {
    // Revoke all sessions on the server (delete all auth.sessions records for this user)
    // Don't pass sessionId so it deletes all sessions
    const { error: revokeError } = await supabase.functions.invoke('revoke-all-sessions', {
      body: {} // Empty body = revoke all sessions
    })
    if (revokeError) {
      throw new Error(revokeError.message || 'Failed to revoke sessions')
    }

    // Then sign out locally (this redirects to login)
    await auth.signOut()
  } catch (err) {
    console.error('Failed to sign out everywhere:', err)
    signOutError.value = err instanceof Error ? err.message : 'Failed to sign out everywhere'
  } finally {
    isSigningOut.value = false
  }
}

const handleDeleteAccount = () => {
  confirmPassword.value = ''
  confirmError.value = null
  showDeleteModal.value = true
}

const closeDeleteModal = () => {
  if (confirming.value || deleting.value) return
  showDeleteModal.value = false
}

const performDeletion = async () => {
  deleting.value = true
  try {
    const { error } = await deleteUserAccount()
    if (error) throw new Error(error)
    
    // Sign out explicitly
    await auth.signOut()
    
    // Redirect to login with success message
    if (typeof window !== 'undefined') {
      const message = encodeURIComponent('Your account has been deleted successfully. Thank you for using Finzen.')
      window.location.href = `/login?message=${message}`
    }
  } finally {
    deleting.value = false
  }
}

const confirmDeleteAccount = async () => {
  confirmError.value = null
  if (!auth.user?.email) {
    confirmError.value = 'No email for current user.'
    return
  }
  if (!confirmPassword.value) return
  confirming.value = true
  try {
    const verification = await verifyPasswordWithoutSession(confirmPassword.value)
    if (!verification.success) {
      confirmError.value = verification.error || 'Incorrect password. Please try again.'
      return
    }
    showDeleteModal.value = false
    await performDeletion()
  } catch (e: unknown) {
    confirmError.value = e instanceof Error ? e.message : 'Failed to confirm password'
  } finally {
    confirming.value = false
  }
}


const handleChangePassword = async () => {
  passwordChangeError.value = null
  passwordChangeSuccess.value = false

  // Validation
  if (!currentPassword.value || !newPassword.value || !confirmNewPassword.value) {
    passwordChangeError.value = 'All fields are required'
    return
  }

  if (newPassword.value.length < 6) {
    passwordChangeError.value = 'New password must be at least 6 characters'
    return
  }

  if (newPassword.value !== confirmNewPassword.value) {
    passwordChangeError.value = 'New passwords do not match'
    return
  }

  if (currentPassword.value === newPassword.value) {
    passwordChangeError.value = 'New password must be different from current password'
    return
  }

  changingPassword.value = true

  try {
    // First, verify the current password (this won't leave a phantom session)
    const verification = await verifyPasswordWithoutSession(currentPassword.value)
    if (!verification.success) {
      passwordChangeError.value = verification.error || 'Current password is incorrect'
      return
    }

    // Update the password
    const { error: updateError } = await supabaseRequest<any>(
      client => client.auth.updateUser({
        password: newPassword.value
      }),
      { context: 'settings.changePassword', suppressAuthHandling: true, returnResponse: true }
    )

    if (updateError) {
      passwordChangeError.value = updateError.message || 'Failed to change password'
      return
    }

    // Success
    passwordChangeSuccess.value = true
    currentPassword.value = ''
    newPassword.value = ''
    confirmNewPassword.value = ''

    setTimeout(() => {
      passwordChangeSuccess.value = false
    }, 3000)

  } catch (err) {
    passwordChangeError.value = err instanceof Error ? err.message : 'Failed to change password'
  } finally {
    changingPassword.value = false
  }
}

const handleMarketingOptInChange = async () => {
  marketingOptInError.value = null
  marketingOptInSuccess.value = false
  
  if (!auth.user?.id) {
    marketingOptInError.value = 'User not authenticated'
    return
  }

  updatingMarketingOptIn.value = true

  try {
    const now = new Date().toISOString()
    const updateData: any = {
      marketing_opt_in: marketingOptIn.value,
      updated_at: now
    }

    if (marketingOptIn.value) {
      updateData.marketing_opt_in_at = now
      updateData.marketing_opt_out_at = null
    } else {
      updateData.marketing_opt_out_at = now
    }

    // Update users table
    try {
      await supabaseRequest(
        client => client
          .from('users')
          .update(updateData)
          .eq('id', auth.user!.id),
        { context: 'settings.updateMarketingOptIn', retries: 1 }
      )
    } catch (updateError: any) {
      // Revert the toggle on error
      marketingOptIn.value = !marketingOptIn.value
      marketingOptInError.value = updateError?.message || 'Failed to update email preferences'
      return
    }

    // Sync to Resend (fire-and-forget)
    const userEmail = auth.user?.email
    if (userEmail) {
      supabaseRequest(
        client => client.functions.invoke('sync-user-to-resend', {
          body: {
            email: userEmail,
            marketing_opt_in: marketingOptIn.value
          }
        }),
        { context: 'settings.syncResend', suppressAuthHandling: true, retries: 0 }
      ).catch(err => {
        // Log but don't show error to user
        console.warn('[Settings] Failed to sync to Resend:', err)
      })
    }

    // Success
    marketingOptInSuccess.value = true
    setTimeout(() => {
      marketingOptInSuccess.value = false
    }, 3000)

    // Update userProfile ref
    if (userProfile.value) {
      userProfile.value.marketing_opt_in = marketingOptIn.value
      userProfile.value.marketing_opt_in_at = marketingOptIn.value ? now : userProfile.value.marketing_opt_in_at
      userProfile.value.marketing_opt_out_at = !marketingOptIn.value ? now : null
    }

  } catch (err) {
    // Revert the toggle on error
    marketingOptIn.value = !marketingOptIn.value
    marketingOptInError.value = err instanceof Error ? err.message : 'Failed to update email preferences'
  } finally {
    updatingMarketingOptIn.value = false
  }
}

const handleStartOver = () => {
  resetConfirmPassword.value = ''
  resetConfirmError.value = null
  showResetModal.value = true
}

const closeResetModal = () => {
  if (confirmingReset.value || resetting.value) return
  showResetModal.value = false
}

const performReset = async () => {
  resetting.value = true
  resetError.value = null
  try {
    const result = await resetUserData()
    
    if (result.error) {
      resetError.value = result.error
      return
    }
    
    // Close the modal
    showResetModal.value = false
    
    // Small delay to ensure database commit
    await new Promise(resolve => setTimeout(resolve, 300))

    // Sign out explicitly (session will be invalidated by Supabase anyway after service role bulk delete)
    await auth.signOut()
    
    // Redirect to login with success message
    if (typeof window !== 'undefined') {
      const message = encodeURIComponent('Your account has been reset successfully. Please log in again to start fresh.')
      window.location.href = `/login?message=${message}`
    }
  } catch (err) {
    console.error('[Reset] Error:', err)
    resetError.value = err instanceof Error ? err.message : 'Failed to reset data'
  } finally {
    resetting.value = false
  }
}

const confirmStartOver = async () => {
  resetConfirmError.value = null
  if (!auth.user?.email) {
    resetConfirmError.value = 'No email for current user.'
    return
  }
  if (!resetConfirmPassword.value) return
  confirmingReset.value = true
  try {
    const verification = await verifyPasswordWithoutSession(resetConfirmPassword.value)
    if (!verification.success) {
      resetConfirmError.value = verification.error || 'Incorrect password. Please try again.'
      return
    }
    showResetModal.value = false
    await performReset()
  } catch (e: unknown) {
    resetConfirmError.value = e instanceof Error ? e.message : 'Failed to confirm password'
  } finally {
    confirmingReset.value = false
  }
}

const formatDate = (dateString?: string) => {
  if (!dateString) return 'Unknown'
  return formatDateMedium(new Date(dateString), 'en-US')
}

const formatNumber = (num: number) => {
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 8
  }).format(num)
}

const formatCooldown = (seconds: number) => {
  if (seconds < 60) return `${seconds}s`
  const minutes = Math.floor(seconds / 60)
  const secs = seconds % 60
  return secs > 0 ? `${minutes}m ${secs}s` : `${minutes}m`
}

const cancelDataIntegrityCheck = () => {
  integrityCancelled.value = true
  checkingIntegrity.value = false
  integrityError.value = 'Operation cancelled by user. Some balances may have been partially updated.'
  removeBeforeUnloadHandler()
}

const addBeforeUnloadHandler = () => {
  beforeUnloadHandler = (e: BeforeUnloadEvent) => {
    if (checkingIntegrity.value) {
      e.preventDefault()
      e.returnValue = 'A data integrity check is in progress. Are you sure you want to leave? Some balances may be partially updated.'
      return e.returnValue
    }
  }
  window.addEventListener('beforeunload', beforeUnloadHandler)
}

const removeBeforeUnloadHandler = () => {
  if (beforeUnloadHandler) {
    window.removeEventListener('beforeunload', beforeUnloadHandler)
    beforeUnloadHandler = null
  }
}

const runDataIntegrityCheck = async () => {
  // Check rate limit (once per hour)
  const lastCheck = localStorage.getItem('lastIntegrityCheck')
  const now = Date.now()
  const oneHour = 60 * 60 * 1000
  
  if (lastCheck && (now - parseInt(lastCheck)) < oneHour) {
    const remaining = Math.ceil((oneHour - (now - parseInt(lastCheck))) / 1000)
    integrityCooldown.value = remaining
    return
  }

  checkingIntegrity.value = true
  integrityError.value = null
  integrityResult.value = null
  integrityCancelled.value = false
  
  // Add beforeunload handler to warn user
  addBeforeUnloadHandler()

  try {
    const { useTransactionsStore } = await import('@/stores/transactions')
    const tStore = useTransactionsStore()
    
    // Check for cancellation before starting
    if (integrityCancelled.value) {
      removeBeforeUnloadHandler()
      return
    }
    
    // Run the integrity check with cancellation support
    const issues = await tStore.checkDataIntegrity(integrityCancelled)
    
    // Check if cancelled during check
    if (integrityCancelled.value) {
      integrityError.value = 'Operation cancelled. No changes were made.'
      removeBeforeUnloadHandler()
      return
    }
    
    // If issues found, ask user before auto-fixing
    if (issues.length > 0) {
      const shouldFix = await confirm(
        `Found ${issues.length} account(s) with balance discrepancies.\n\nThis will recalculate and update account balances based on your transactions.\n\nContinue with automatic fix?`,
        {
          title: 'Fix Balance Discrepancies',
          confirmText: 'Fix Now',
          cancelText: 'Cancel',
          variant: 'default'
        }
      )
      
      if (!shouldFix || integrityCancelled.value) {
        integrityResult.value = { issues }
        removeBeforeUnloadHandler()
        return
      }
      
      console.log(`[Settings] Found ${issues.length} integrity issues, auto-fixing...`)
      
      // Recalculate with cancellation support
      await tStore.recalculateAccountBalances(undefined, integrityCancelled)
      
      // Check if cancelled during recalculation
      if (integrityCancelled.value) {
        integrityError.value = 'Recalculation was cancelled. Some balances may have been partially updated. Please run the check again to ensure consistency.'
        // Refresh accounts to see current state
        const { useAccountsStore } = await import('@/stores/accounts')
        const aStore = useAccountsStore()
        await aStore.fetchAccounts()
        removeBeforeUnloadHandler()
        return
      }
      
      // Refresh accounts to get updated balances
      const { useAccountsStore } = await import('@/stores/accounts')
      const aStore = useAccountsStore()
      await aStore.fetchAccounts()
    }
    
    integrityResult.value = { issues }
    
    // Set rate limit only on successful completion
    localStorage.setItem('lastIntegrityCheck', now.toString())
    integrityCooldown.value = 3600 // 1 hour in seconds
    
    // Start cooldown timer
    if (integrityCooldownInterval) {
      clearInterval(integrityCooldownInterval)
    }
    integrityCooldownInterval = window.setInterval(() => {
      integrityCooldown.value = Math.max(0, integrityCooldown.value - 1)
      if (integrityCooldown.value === 0 && integrityCooldownInterval) {
        clearInterval(integrityCooldownInterval)
        integrityCooldownInterval = null
      }
    }, 1000)
    
  } catch (error) {
    // Check if error is due to cancellation
    if (integrityCancelled.value) {
      integrityError.value = 'Operation was cancelled. Some balances may have been partially updated.'
    } else if (error instanceof Error && error.message.includes('cancelled')) {
      integrityError.value = error.message
    } else {
      integrityError.value = error instanceof Error ? error.message : 'Failed to check data integrity'
      console.error('Data integrity check failed:', error)
    }
  } finally {
    checkingIntegrity.value = false
    removeBeforeUnloadHandler()
  }
}

// Check cooldown on mount
onMounted(async () => {
  // Load only essential data for General section
  await Promise.all([
    initializeAccounts(),
    loadUserProfile(),
    loadFiatCurrencies()
  ])
  // Session count will be loaded when Security section is viewed

  // Fetch user role for admin-only UI (e.g. Data Integrity in Advanced)
  const userId = auth.user?.id
  if (userId) {
    try {
      const result = await supabaseRequest<{ role?: string }>(
        client => client.from('users').select('role').eq('id', userId).single(),
        { context: 'settings.checkAdmin', retries: 1, returnResponse: true }
      )
      isAdmin.value = result?.data?.role === 'admin'
    } catch {
      // leave isAdmin false
    }
  }

  // Check if there's an active cooldown
  const lastCheck = localStorage.getItem('lastIntegrityCheck')
  if (lastCheck) {
    const now = Date.now()
    const oneHour = 60 * 60 * 1000
    const elapsed = now - parseInt(lastCheck)
    if (elapsed < oneHour) {
      const remaining = Math.ceil((oneHour - elapsed) / 1000)
      integrityCooldown.value = remaining
      integrityCooldownInterval = window.setInterval(() => {
        integrityCooldown.value = Math.max(0, integrityCooldown.value - 1)
        if (integrityCooldown.value === 0 && integrityCooldownInterval) {
          clearInterval(integrityCooldownInterval)
          integrityCooldownInterval = null
        }
      }, 1000)
    }
  }
  
  // Start timer immediately (always running for seamless count-up)
  startTimer()
  
  // Watch for changes to lastPriceRefreshAttempt in the store and update immediately
  const { useAccountsStore } = await import('@/stores/accounts')
  const aStore = useAccountsStore()
  
  // Watch for changes to lastPriceRefreshAttempt and update connection status
  accountsStoreWatcher = watch(
    () => aStore.lastPriceRefreshAttempt,
    () => {
      // When refresh attempts change, update connection status immediately
      if (activeSection.value === 'advanced') {
        void refreshConnectionStatus()
      }
    },
    { deep: true }
  )
  
  // Start connection status auto-refresh (only if on Advanced section)
  if (activeSection.value === 'advanced') {
    void refreshConnectionStatus()
    startConnectionStatusAutoRefresh()
  }
  
  // Initialize scroll fade state
  // Use nextTick to ensure DOM is ready
  setTimeout(() => {
    updateScrollState()
    
    // Watch for resize events
    window.addEventListener('resize', updateScrollState)
    
    // Use ResizeObserver to detect when nav size changes
    if (settingsNav.value) {
      const resizeObserver = new ResizeObserver(() => {
        updateScrollState()
      })
      resizeObserver.observe(settingsNav.value)
      
      // Store observer for cleanup
      ;(settingsNav.value as any).__resizeObserver = resizeObserver
    }
  }, 100)
})

// Watch for section changes to fetch session count when Security is viewed
watch(activeSection, (newSection) => {
  if (newSection === 'security' && !isLoadingSessionCount.value) {
    void fetchSessionCount()
  }
  // Update scroll state when section changes (layout might change)
  setTimeout(() => updateScrollState(), 50)
})

// Watch for section changes to start/stop connection status refresh
watch(activeSection, (newSection) => {
  if (newSection === 'advanced') {
    // Refresh immediately when entering advanced section
    void refreshConnectionStatus()
    startConnectionStatusAutoRefresh()
  } else {
    // Stop checking for new prices when leaving, but keep timer running
    if (connectionStatusInterval) {
      clearInterval(connectionStatusInterval)
      connectionStatusInterval = null
    }
    // Keep timer running so count-up continues seamlessly
  }
})


// Check if user has any accounts of a specific asset type
// This is called with the accounts store already loaded
const hasAccountsOfType = (
  assetType: 'crypto' | 'stocks' | 'commodities' | 'forex',
  accounts: any[],
  accountTypes: any[]
): boolean => {
  return accounts.some((account) => {
    const accountType = accountTypes.find(t => t.id === account.account_type_id)
    if (!accountType) return false
    return accountType.category === assetType
  })
}

// Store both last check time and latest price timestamp
const connectionTimestamps = ref<{
  crypto: { lastChecked: number | null; latestPrice: number | null }
  stocks: { lastChecked: number | null; latestPrice: number | null }
  commodities: { lastChecked: number | null; latestPrice: number | null }
  forex: { lastChecked: number | null; latestPrice: number | null }
}>({
  crypto: { lastChecked: null, latestPrice: null },
  stocks: { lastChecked: null, latestPrice: null },
  commodities: { lastChecked: null, latestPrice: null },
  forex: { lastChecked: null, latestPrice: null }
})

// Store whether user has accounts of each type (updated in refreshConnectionStatus)
const hasAccountsByType = ref<{
  crypto: boolean
  stocks: boolean
  commodities: boolean
  forex: boolean
}>({
  crypto: false,
  stocks: false,
  commodities: false,
  forex: false
})

// Current time for reactive updates (updates every second)
const currentTime = ref(Date.now())

// Format time since last update (calculated from timestamp difference)
const formatTimeSince = (timestamp: number | null): string => {
  if (!timestamp) return 'Never'
  
  // Ensure we don't show negative time (fixes the -01 flash)
  const elapsedMs = Math.max(0, currentTime.value - timestamp)
  const elapsedSeconds = Math.floor(elapsedMs / 1000)
  const elapsedMinutes = Math.floor(elapsedSeconds / 60)
  const elapsedHours = Math.floor(elapsedMinutes / 60)
  const elapsedDays = Math.floor(elapsedHours / 24)
  
  if (elapsedSeconds < 60) return `${elapsedSeconds}s`
  if (elapsedMinutes < 60) {
    // Show mm:ss format for minutes
    const remainingSeconds = elapsedSeconds % 60
    return `${elapsedMinutes}:${remainingSeconds.toString().padStart(2, '0')}`
  }
  if (elapsedHours < 24) return `${elapsedHours}h`
  return `${elapsedDays}d`
}

// Determine status based on latest price and last check time
const getConnectionStatus = (
  assetType: 'crypto' | 'stocks' | 'commodities' | 'forex',
  lastChecked: number | null,
  latestPrice: number | null,
  hasAccounts: boolean = true
): ConnectionStatus => {
  // First check if user has any accounts of this type
  // Forex is special - always needed for currency conversions, so skip the check
  if (!hasAccounts && assetType !== 'forex') {
    return {
      status: 'not_tracking',
      message: 'Not tracking any assets',
      lastUpdate: 'N/A',
      lastUpdateTime: null
    }
  }
  
  // If we have accounts but no check time and no latest price, show error
  if (!lastChecked && !latestPrice) {
    return {
      status: 'error',
      message: 'No recent data',
      lastUpdate: 'Never',
      lastUpdateTime: null
    }
  }
  
  // Use latestPrice timestamp if available, otherwise use lastChecked
  // This fixes the issue where lastChecked might be null but latestPrice exists
  const effectiveTimestamp = latestPrice || lastChecked
  if (!effectiveTimestamp) {
    return {
      status: 'error',
      message: 'No recent data',
      lastUpdate: 'Never',
      lastUpdateTime: null
    }
  }
  
  // Calculate elapsed times (ensure non-negative to fix -01 flash)
  const latestPriceSeconds = latestPrice ? Math.max(0, Math.floor((currentTime.value - latestPrice) / 1000)) : Infinity
  const lastCheckedSeconds = lastChecked ? Math.max(0, Math.floor((currentTime.value - lastChecked) / 1000)) : Infinity
  
  // Status logic:
  // Priority 1: Check latest price freshness
  // - Green: < 2:30 minutes (150 seconds)
  // - Yellow: 2:30 - 5:00 minutes (150-300 seconds)
  // - Red: > 5:00 minutes (300+ seconds)
  // Priority 2: If latest price is stale, check last checked time
  // - Green: < 1:10 minutes (70 seconds)
  // - Yellow: 1:10 - 2:00 minutes (70-120 seconds)
  // - Red: > 2:00 minutes (120+ seconds)
  
  let status: 'connected' | 'warning' | 'error'
  let message: string
  
  if (latestPriceSeconds < 150) {
    // Latest price is fresh - use that for status
    status = 'connected'
    message = 'Connected'
  } else if (latestPriceSeconds < 300) {
    status = 'warning'
    message = 'Check connection'
  } else {
    // Latest price is stale - check last checked time
    if (lastCheckedSeconds < 70) {
      status = 'connected'
      message = 'Connected'
    } else if (lastCheckedSeconds < 120) {
      status = 'warning'
      message = 'Check connection'
    } else {
      status = 'error'
      message = 'No recent data'
    }
  }
  
  return {
    status,
    message,
    lastUpdate: formatTimeSince(effectiveTimestamp),
    lastUpdateTime: effectiveTimestamp
  }
}

// Fetch connection status - get both last check time and latest price timestamp
const refreshConnectionStatus = async () => {
  refreshingConnectionStatus.value = true
  
  try {
    const { useAccountsStore } = await import('@/stores/accounts')
    const aStore = useAccountsStore()
    
    // Get last refresh attempt times (when we last checked for prices)
    const lastChecked = {
      crypto: aStore.lastPriceRefreshAttempt.crypto,
      stocks: aStore.lastPriceRefreshAttempt.stocks,
      commodities: aStore.lastPriceRefreshAttempt.commodities,
      forex: aStore.lastPriceRefreshAttempt.forex
    }
    
    // Also get latest price timestamps from price_cache
    const stockSymbols = new Set<string>()
    const cryptoIds = new Set<string>()
    const metalSymbols = new Set<string>()
    const forexForeigns = new Set<string>()
    
    aStore.accounts.forEach((account) => {
      const accountType = aStore.accountTypes.find(t => t.id === account.account_type_id)
      if (!accountType) return
      if (accountType.category === 'stocks' && account.asset_symbol) stockSymbols.add(account.asset_symbol)
      if (accountType.category === 'crypto' && account.asset_symbol) cryptoIds.add(account.asset_symbol)
      if (accountType.category === 'commodities' && account.currency_code) metalSymbols.add(account.currency_code)
      if (accountType.category === 'forex' && account.currency_code) forexForeigns.add(account.currency_code)
    })
    
    const primaryCurrency = aStore.userPrimaryCurrency || 'USD'
    const cryptoKeys = Array.from(cryptoIds).map(id => `crypto:${id}`)
    const stockKeys = Array.from(stockSymbols).map(sym => `stock:${sym}`)
    const commodityKeys = Array.from(metalSymbols).map(sym => `metal:${sym}`)
    const forexKeys: string[] = []
    Array.from(forexForeigns).forEach(code => {
      forexKeys.push(`forex:${code}${primaryCurrency}`)
      forexKeys.push(`forex:USD${code}`)
    })
    if (primaryCurrency !== 'USD') forexKeys.push(`forex:USD${primaryCurrency}`)
    
    const allKeys = [...cryptoKeys, ...stockKeys, ...commodityKeys, ...forexKeys]
    
    let latestPrice: { crypto: number | null; stocks: number | null; commodities: number | null; forex: number | null } = {
      crypto: null,
      stocks: null,
      commodities: null,
      forex: null
    }
    
    if (allKeys.length > 0) {
      const rows = await supabaseRequest<Array<{ key: string; updated_at: string }> | null>(
        client => client
          .from('price_cache')
          .select('key, updated_at')
          .in('key', allKeys),
        { context: 'settings.connectionStatus', retries: 1 }
      ) || []
      
      // Find most recent price update for each asset class
      for (const row of rows) {
        const timestamp = new Date(row.updated_at).getTime()
        
        if (row.key.startsWith('crypto:')) {
          if (!latestPrice.crypto || timestamp > latestPrice.crypto) latestPrice.crypto = timestamp
        } else if (row.key.startsWith('stock:')) {
          if (!latestPrice.stocks || timestamp > latestPrice.stocks) latestPrice.stocks = timestamp
        } else if (row.key.startsWith('metal:')) {
          if (!latestPrice.commodities || timestamp > latestPrice.commodities) latestPrice.commodities = timestamp
        } else if (row.key.startsWith('forex:')) {
          if (!latestPrice.forex || timestamp > latestPrice.forex) latestPrice.forex = timestamp
        }
      }
    }
    
    // Update timestamps (will trigger reactive updates)
    // For forex, if lastChecked is null but we have latestPrice, use latestPrice as lastChecked
    // (forex is always needed for conversions, so price cache updates count as "checked")
    const forexLastChecked = lastChecked.forex || latestPrice.forex
    
    connectionTimestamps.value = {
      crypto: { lastChecked: lastChecked.crypto, latestPrice: latestPrice.crypto },
      stocks: { lastChecked: lastChecked.stocks, latestPrice: latestPrice.stocks },
      commodities: { lastChecked: lastChecked.commodities, latestPrice: latestPrice.commodities },
      forex: { lastChecked: forexLastChecked, latestPrice: latestPrice.forex }
    }
    
    // Check which asset types have accounts
    const hasCryptoAccounts = hasAccountsOfType('crypto', aStore.accounts, aStore.accountTypes)
    const hasStocksAccounts = hasAccountsOfType('stocks', aStore.accounts, aStore.accountTypes)
    const hasCommoditiesAccounts = hasAccountsOfType('commodities', aStore.accounts, aStore.accountTypes)
    const hasForexAccounts = hasAccountsOfType('forex', aStore.accounts, aStore.accountTypes)
    
    // Store hasAccounts state for timer updates
    hasAccountsByType.value = {
      crypto: hasCryptoAccounts,
      stocks: hasStocksAccounts,
      commodities: hasCommoditiesAccounts,
      forex: hasForexAccounts
    }
    
    // Update status for each asset class (based on last check time)
    // Forex always needs to be tracked (for currency conversions), so always pass true
    connectionStatus.value = {
      crypto: getConnectionStatus('crypto', lastChecked.crypto, latestPrice.crypto, hasCryptoAccounts),
      stocks: getConnectionStatus('stocks', lastChecked.stocks, latestPrice.stocks, hasStocksAccounts),
      commodities: getConnectionStatus('commodities', lastChecked.commodities, latestPrice.commodities, hasCommoditiesAccounts),
      forex: getConnectionStatus('forex', forexLastChecked, latestPrice.forex, true) // Always true - needed for conversions
    }
    
  } catch (error) {
    console.error('Failed to fetch connection status:', error)
    connectionStatus.value = {
      crypto: { status: 'error', message: 'Error checking', lastUpdate: 'Unknown', lastUpdateTime: null },
      stocks: { status: 'error', message: 'Error checking', lastUpdate: 'Unknown', lastUpdateTime: null },
      commodities: { status: 'error', message: 'Error checking', lastUpdate: 'Unknown', lastUpdateTime: null },
      forex: { status: 'error', message: 'Error checking', lastUpdate: 'Unknown', lastUpdateTime: null }
    }
  } finally {
    refreshingConnectionStatus.value = false
  }
}

// Timer that updates currentTime every second (for reactive count-up)
let timerInterval: number | null = null

const startTimer = () => {
  if (timerInterval) {
    clearInterval(timerInterval)
  }
  
  // Update currentTime every second to trigger reactive updates
  timerInterval = window.setInterval(() => {
    currentTime.value = Date.now()
    
    // Only update status if we're on the advanced section (to avoid unnecessary work)
    if (activeSection.value === 'advanced') {
      // Update status based on elapsed time, using cached hasAccounts state
      // Forex always needs to be tracked (for currency conversions), so always pass true
      connectionStatus.value = {
        crypto: getConnectionStatus('crypto', connectionTimestamps.value.crypto.lastChecked, connectionTimestamps.value.crypto.latestPrice, hasAccountsByType.value.crypto),
        stocks: getConnectionStatus('stocks', connectionTimestamps.value.stocks.lastChecked, connectionTimestamps.value.stocks.latestPrice, hasAccountsByType.value.stocks),
        commodities: getConnectionStatus('commodities', connectionTimestamps.value.commodities.lastChecked, connectionTimestamps.value.commodities.latestPrice, hasAccountsByType.value.commodities),
        forex: getConnectionStatus('forex', connectionTimestamps.value.forex.lastChecked, connectionTimestamps.value.forex.latestPrice, true) // Always true - needed for conversions
      }
    }
  }, 1000)
}

// Auto-refresh connection status every 30 seconds to check for new prices
const startConnectionStatusAutoRefresh = () => {
  if (connectionStatusInterval) {
    clearInterval(connectionStatusInterval)
  }
  
  // Initial refresh to get current timestamps
  void refreshConnectionStatus()
  
  // Refresh every 30 seconds to check for new price updates
  connectionStatusInterval = window.setInterval(() => {
    void refreshConnectionStatus()
  }, 30000)
  
  // Start the timer (always running, even when not on settings page)
  startTimer()
}

// Cleanup on unmount
onUnmounted(() => {
  if (integrityCooldownInterval) {
    clearInterval(integrityCooldownInterval)
    integrityCooldownInterval = null
  }
  if (connectionStatusInterval) {
    clearInterval(connectionStatusInterval)
    connectionStatusInterval = null
  }
  if (accountsStoreWatcher) {
    accountsStoreWatcher()
    accountsStoreWatcher = null
  }
  // Keep timer running even after unmount for seamless experience
  // Timer will be cleaned up on page unload automatically
  removeBeforeUnloadHandler()
  // If check was in progress, mark as cancelled to prevent partial updates
  if (checkingIntegrity.value) {
    integrityCancelled.value = true
  }
  
  // Clean up scroll fade observers
  window.removeEventListener('resize', updateScrollState)
  if (settingsNav.value && (settingsNav.value as any).__resizeObserver) {
    ;(settingsNav.value as any).__resizeObserver.disconnect()
  }
})
</script> 