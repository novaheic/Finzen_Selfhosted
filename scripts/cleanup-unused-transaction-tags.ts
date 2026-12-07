/**
 * Delete transaction_tags that have no matching transactions.
 *
 * Usage:
 *   npx tsx scripts/cleanup-unused-transaction-tags.ts
 *
 * Prerequisites:
 *   Set environment variables first (PowerShell):
 *   Get-Content .env.local | ForEach-Object { if($_ -match "^([^=]+)=(.*)$") { [Environment]::SetEnvironmentVariable($matches[1], $matches[2]) } }
 */

import { createClient } from '@supabase/supabase-js'

const supabaseUrl = process.env.VITE_SUPABASE_URL
const supabaseKey = process.env.VITE_SUPABASE_SERVICE_KEY || process.env.VITE_SUPABASE_ANON_KEY

if (!supabaseUrl || !supabaseKey) {
  console.error('❌ Missing required environment variables:')
  console.error('   - VITE_SUPABASE_URL')
  console.error('   - VITE_SUPABASE_SERVICE_KEY (or VITE_SUPABASE_ANON_KEY)')
  process.exit(1)
}

const supabase = createClient(supabaseUrl, supabaseKey)

type TagRow = {
  id: string
  user_id: string
  tag_name_hash: string | null
  transaction_type: 'inflow' | 'outflow'
}

async function fetchTags(offset: number, limit: number) {
  const { data, error } = await supabase
    .from('transaction_tags')
    .select('id,user_id,tag_name_hash,transaction_type')
    .order('id', { ascending: true })
    .range(offset, offset + limit - 1)

  if (error) throw error
  return (data || []) as TagRow[]
}

async function tagHasTransactions(tag: TagRow): Promise<boolean> {
  if (!tag.tag_name_hash) return false
  const { data, error } = await supabase
    .from('transactions')
    .select('id')
    .eq('user_id', tag.user_id)
    .eq('transaction_type', tag.transaction_type)
    .eq('payee_hash', tag.tag_name_hash)
    .limit(1)

  if (error) throw error
  return (data || []).length > 0
}

async function run() {
  const batchSize = 200
  let offset = 0
  let scanned = 0
  let deleted = 0

  while (true) {
    const tags = await fetchTags(offset, batchSize)
    if (tags.length === 0) break

    for (const tag of tags) {
      scanned++
      const hasTx = await tagHasTransactions(tag)
      if (hasTx) continue

      const { error } = await supabase
        .from('transaction_tags')
        .delete()
        .eq('id', tag.id)

      if (error) throw error
      deleted++
    }

    offset += batchSize
    console.log(`Scanned ${scanned}, deleted ${deleted}`)
  }

  console.log(`✅ Done. Scanned ${scanned}, deleted ${deleted}`)
}

run().catch((e) => {
  console.error('❌ Cleanup failed:', e)
  process.exit(1)
})
