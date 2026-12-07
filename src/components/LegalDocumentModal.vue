<template>
  <div
    class="fixed inset-0 flex items-center justify-center
           bg-[#E9E9E9]/80 dark:bg-[#121212]/80 backdrop-blur-sm
           z-[60] p-4"
    @click.self="$emit('close')">
    <!-- Main Modal Container -->
    <div
      class="bg-[#ECECEC] dark:bg-[#1B1B1B] rounded-[15px]
           w-full max-w-4xl max-h-[90vh] flex flex-col
           shadow-[2px_4px_25px_0px_rgba(0,0,0,0.12)]
           dark:shadow-[2px_4px_30px_0px_rgba(0,0,0,0.09)]">
      
      <!-- Header -->
      <div class="px-8 pt-6 pb-4 border-b border-black/10 dark:border-white/10">
        <div class="flex items-center justify-between">
          <h2 class="text-2xl font-montserrat font-bold text-black dark:text-white">
            {{ documentTitle }}
          </h2>
          <button
            @click="$emit('close')"
            class="text-black/60 dark:text-white/60 hover:text-black dark:hover:text-white transition-colors">
            <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
        <p class="text-sm text-black/60 dark:text-white/60 mt-1 font-montserrat">
          Last Updated: {{ lastUpdated }}
        </p>
      </div>

      <!-- Content (Scrollable) -->
      <div class="overflow-y-auto px-8 py-6 flex-1 min-h-0">
        <div v-if="loading" class="text-center py-8">
          <p class="text-sm text-black/60 dark:text-white/60 font-montserrat">Loading document...</p>
        </div>
        <div v-else-if="error" class="text-center py-8">
          <p class="text-sm text-red-600 dark:text-red-400 font-montserrat">{{ error }}</p>
        </div>
        <div 
          v-else
          ref="contentRef"
          class="legal-document-content prose prose-sm max-w-none dark:prose-invert"
          v-html="formattedContent">
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, nextTick } from 'vue'
import { marked } from 'marked'

const props = defineProps<{
  documentType: 'privacy' | 'terms' | 'cookies' | 'impressum'
}>()

const emit = defineEmits<{
  close: []
}>()

const contentRef = ref<HTMLElement>()
const loading = ref(true)
const error = ref<string | null>(null)
const formattedContent = ref('')

const documentInfo = {
  privacy: {
    title: 'Privacy Policy',
    lastUpdated: 'January 2025',
    file: '/docs/PRIVACY_POLICY.md'
  },
  terms: {
    title: 'Terms of Service',
    lastUpdated: 'January 2025',
    file: '/docs/TERMS_OF_SERVICE.md'
  },
  cookies: {
    title: 'Cookie & Storage Policy',
    lastUpdated: 'January 2025',
    file: '/docs/COOKIE_POLICY.md'
  },
  impressum: {
    title: 'Impressum',
    lastUpdated: 'January 2025',
    file: '/docs/IMPRESSUM.md'
  }
}

const currentDoc = computed(() => documentInfo[props.documentType])
const documentTitle = computed(() => currentDoc.value.title)
const lastUpdated = computed(() => currentDoc.value.lastUpdated)

// Configure marked for security
marked.setOptions({
  breaks: true,
  gfm: true
})

onMounted(async () => {
  try {
    loading.value = true
    error.value = null
    
    const response = await fetch(currentDoc.value.file)
    if (!response.ok) {
      throw new Error(`Failed to load document: ${response.statusText}`)
    }
    
    const markdown = await response.text()
    
    // Convert markdown to HTML
    formattedContent.value = marked.parse(markdown) as string
    
    // Apply custom styles after rendering
    await nextTick()
    applyCustomStyles()
  } catch (err) {
    console.error('Failed to load legal document:', err)
    error.value = err instanceof Error ? err.message : 'Failed to load document. Please try again later.'
  } finally {
    loading.value = false
  }
})

function applyCustomStyles() {
  if (!contentRef.value) return
  
  // Remove the first h1 (title) since we show it in the header
  const firstH1 = contentRef.value.querySelector('h1')
  if (firstH1) {
    firstH1.remove()
  }
  
  // Style headings with better spacing
  const headings = contentRef.value.querySelectorAll('h1, h2, h3, h4')
  let h2Count = 0
  headings.forEach((heading) => {
    heading.classList.add('font-montserrat', 'font-bold', 'text-black', 'dark:text-white')
    if (heading.tagName === 'H1') {
      heading.classList.add('text-2xl', 'mb-6', 'mt-10', 'first:mt-0', 'pb-2', 'border-b', 'border-black/10', 'dark:border-white/10')
    } else if (heading.tagName === 'H2') {
      h2Count++
      heading.classList.add('text-xl', 'mb-4', 'mt-8', 'scroll-mt-4', 'pt-2')
      heading.id = heading.textContent?.toLowerCase()
        .replace(/[^\w\s-]/g, '')
        .replace(/\s+/g, '-') || ''
      // Add visual separator before h2 sections (except first)
      if (h2Count > 1) {
        const separator = document.createElement('div')
        separator.className = 'h-px bg-black/10 dark:bg-white/10 my-8'
        heading.parentNode?.insertBefore(separator, heading)
      }
    } else if (heading.tagName === 'H3') {
      heading.classList.add('text-lg', 'mb-3', 'mt-6', 'font-semibold')
    } else {
      heading.classList.add('text-base', 'mb-2', 'mt-4', 'font-semibold')
    }
  })
  
  // Style paragraphs with better spacing
  const paragraphs = contentRef.value.querySelectorAll('p')
  paragraphs.forEach((p) => {
    // Skip if it's inside a list or other container
    if (p.closest('li') || p.closest('blockquote')) return
    p.classList.add('text-sm', 'text-black/80', 'dark:text-white/80', 'mb-5', 'leading-relaxed', 'font-montserrat')
  })
  
  // Style lists with better spacing
  const lists = contentRef.value.querySelectorAll('ul, ol')
  lists.forEach((list) => {
    list.classList.add('mb-6', 'ml-6', 'space-y-3')
    const items = list.querySelectorAll('li')
    items.forEach((item) => {
      item.classList.add('text-sm', 'text-black/80', 'dark:text-white/80', 'font-montserrat', 'leading-relaxed')
      // Style paragraphs inside list items
      const itemParagraphs = item.querySelectorAll('p')
      itemParagraphs.forEach((p) => {
        p.classList.add('mb-2', 'last:mb-0')
      })
    })
  })
  
  // Style strong/bold
  const strong = contentRef.value.querySelectorAll('strong')
  strong.forEach((s) => {
    s.classList.add('font-semibold', 'text-black', 'dark:text-white')
  })
  
  // Style links
  const links = contentRef.value.querySelectorAll('a')
  links.forEach((link) => {
    link.classList.add('text-indigo-600', 'dark:text-indigo-400', 'hover:underline', 'font-medium')
    link.setAttribute('target', '_blank')
    link.setAttribute('rel', 'noopener noreferrer')
  })
  
  // Style code blocks
  const codeBlocks = contentRef.value.querySelectorAll('code')
  codeBlocks.forEach((code) => {
    if (code.parentElement?.tagName === 'PRE') {
      code.classList.add('block', 'bg-[#F9F9F9]', 'dark:bg-[#111111]', 'p-4', 'rounded-lg', 'overflow-x-auto', 'text-xs', 'font-mono', 'mb-4')
    } else {
      code.classList.add('bg-[#F9F9F9]', 'dark:bg-[#111111]', 'px-1.5', 'py-0.5', 'rounded', 'text-xs', 'font-mono', 'text-black', 'dark:text-white')
    }
  })
  
  // Style blockquotes (for tips)
  const blockquotes = contentRef.value.querySelectorAll('blockquote')
  blockquotes.forEach((blockquote) => {
    blockquote.classList.add('border-l-4', 'border-indigo-500', 'pl-4', 'my-6', 'italic', 'text-black/70', 'dark:text-white/70', 'py-2')
  })
  
  // Style horizontal rules
  const hrs = contentRef.value.querySelectorAll('hr')
  hrs.forEach((hr) => {
    hr.classList.add('my-8', 'border-0', 'border-t', 'border-black/10', 'dark:border-white/10')
  })
  
  // Add tip boxes for specific sections
  addTipBoxes()
}

function addTipBoxes() {
  if (!contentRef.value) return
  
  // Find "Our Privacy Commitment" section and add a tip
  const privacyCommitment = Array.from(contentRef.value.querySelectorAll('h2')).find(
    h => h.textContent?.includes('Our Privacy Commitment')
  )
  if (privacyCommitment) {
    const nextSibling = privacyCommitment.nextElementSibling
    if (nextSibling && nextSibling.tagName === 'P') {
      const tipBox = document.createElement('div')
      tipBox.className = 'mb-6 p-4 bg-blue-50 dark:bg-blue-900/20 rounded-lg border-l-4 border-blue-500'
      tipBox.innerHTML = `
        <p class="text-sm text-blue-900 dark:text-blue-200 font-montserrat leading-relaxed">
          💡 <span class="font-semibold">This isn't marketing speak</span> - it's our technical architecture. Your financial privacy is protected by design, not by policy.
        </p>
      `
      nextSibling.parentNode?.insertBefore(tipBox, nextSibling.nextSibling)
    }
  }
  
  // Add tip for encryption section
  const encryptionSection = Array.from(contentRef.value.querySelectorAll('h3')).find(
    h => h.textContent?.includes('Encrypted Columns')
  )
  if (encryptionSection) {
    const tipBox = document.createElement('div')
    tipBox.className = 'mb-4 p-3 bg-indigo-50 dark:bg-indigo-900/20 rounded-lg'
    tipBox.innerHTML = `
      <p class="text-xs text-indigo-900 dark:text-indigo-300 font-montserrat">
        🔒 <span class="font-semibold">Zero-Trust Architecture:</span> Even we can't read your encrypted financial data. Decryption keys never leave your browser.
      </p>
    `
    encryptionSection.parentNode?.insertBefore(tipBox, encryptionSection.nextSibling)
  }
}
</script>

<style scoped>
.legal-document-content {
  @apply text-black/80 dark:text-white/80;
}

.legal-document-content :deep(h1) {
  @apply font-montserrat font-bold text-black dark:text-white text-2xl mb-6 mt-10 first:mt-0 pb-2 border-b border-black/10 dark:border-white/10;
}

.legal-document-content :deep(h2) {
  @apply font-montserrat font-bold text-black dark:text-white text-xl mb-4 mt-8 pt-2 scroll-mt-4;
}

.legal-document-content :deep(h3) {
  @apply font-montserrat font-semibold text-black dark:text-white text-lg mb-3 mt-6;
}

.legal-document-content :deep(h4) {
  @apply font-montserrat font-semibold text-black dark:text-white text-base mb-2 mt-4;
}

.legal-document-content :deep(p) {
  @apply text-sm text-black/80 dark:text-white/80 mb-5 leading-relaxed font-montserrat;
}

.legal-document-content :deep(ul),
.legal-document-content :deep(ol) {
  @apply mb-6 ml-6 space-y-3;
}

.legal-document-content :deep(li) {
  @apply text-sm text-black/80 dark:text-white/80 font-montserrat leading-relaxed;
}

.legal-document-content :deep(li p) {
  @apply mb-2 last:mb-0;
}

.legal-document-content :deep(strong) {
  @apply font-semibold text-black dark:text-white;
}

.legal-document-content :deep(a) {
  @apply text-indigo-600 dark:text-indigo-400 hover:underline font-medium;
}

.legal-document-content :deep(code) {
  @apply bg-[#F9F9F9] dark:bg-[#111111] px-1.5 py-0.5 rounded text-xs font-mono text-black dark:text-white;
}

.legal-document-content :deep(pre code) {
  @apply block p-4 rounded-lg overflow-x-auto mb-4;
}

.legal-document-content :deep(blockquote) {
  @apply border-l-4 border-indigo-500 pl-4 my-6 italic text-black/70 dark:text-white/70 py-2;
}

.legal-document-content :deep(hr) {
  @apply my-8 border-0 border-t border-black/10 dark:border-white/10;
}
</style>

