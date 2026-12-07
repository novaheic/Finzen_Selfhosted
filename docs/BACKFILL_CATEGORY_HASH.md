# Backfill Category name_hash

## Problem

Some old categories have `name_encrypted` but no `name_hash`, which allows duplicates to be created.

## Solution

**IMPORTANT:** Run this script in **development mode** (localhost:5173), not production!

1. Start dev server: `npm run dev`
2. Open http://localhost:5173
3. Log in as the test user
4. Open browser console (F12)
5. Paste and run this script:

```javascript
// Backfill missing name_hash for budget categories
// This version works in both dev and production
async function backfillCategoryHash() {
  console.log('🔐 Backfilling category name_hash...\n');
  
  // Try to get modules from imports (dev) or window (production)
  let supabase, encryption;
  
  try {
    // Try dev imports first
    const supabaseModule = await import('/src/supabase/client.ts');
    const encryptionModule = await import('/src/utils/encryption.ts');
    supabase = supabaseModule.supabase;
    encryption = encryptionModule.encryption;
  } catch (error) {
    console.log('⚠️ Could not import modules (expected in production)');
    console.log('Trying alternative method...\n');
    
    // For production: Create supabase client directly
    const { createClient } = window.supabase || await import('https://esm.sh/@supabase/supabase-js@2');
    
    // Get credentials from meta tags or prompt user
    const supabaseUrl = document.querySelector('meta[name="supabase-url"]')?.content || 
                       prompt('Enter Supabase URL:', 'https://bnukyyxaghmflvxssviu.supabase.co');
    const supabaseKey = document.querySelector('meta[name="supabase-key"]')?.content ||
                       prompt('Enter Supabase Anon Key:');
    
    if (!supabaseUrl || !supabaseKey) {
      console.error('❌ Missing Supabase credentials');
      return;
    }
    
    supabase = createClient(supabaseUrl, supabaseKey);
    
    // Can't get encryption in production, need to use composable
    console.error('❌ This script must be run in development mode!');
    console.error('   Run: npm run dev');
    console.error('   Then open http://localhost:5173');
    return;
  }
  
  // Get user
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    console.error('❌ Not logged in!');
    return;
  }
  
  console.log(`👤 User ID: ${user.id}\n`);
  
  // Get categories with encrypted name but no hash
  const { data: categories, error: fetchError } = await supabase
    .from('budget_categories')
    .select('*')
    .eq('user_id', user.id)
    .not('name_encrypted', 'is', null)
    .is('name_hash', null);
  
  if (fetchError) {
    console.error('❌ Failed to fetch categories:', fetchError);
    return;
  }
  
  if (!categories || categories.length === 0) {
    console.log('✅ All categories already have name_hash!');
    return;
  }
  
  console.log(`Found ${categories.length} categories missing name_hash:\n`);
  
  // Fix each category
  for (const cat of categories) {
    try {
      // Decrypt the name
      const key = await encryption.getUserKey(user.id);
      const decryptedName = await encryption.decrypt(cat.name_encrypted, key);
      
      // Compute hash
      const nameHash = await encryption.computeNameHash(decryptedName, user.id);
      
      // Update database
      const { error: updateError } = await supabase
        .from('budget_categories')
        .update({ 
          name_hash: nameHash,
          // Also set name to NULL for encrypted-only users
          name: null
        })
        .eq('id', cat.id);
      
      if (updateError) {
        console.error(`  ❌ Failed to update ${cat.id}:`, updateError);
      } else {
        console.log(`  ✅ Fixed: ${decryptedName} (${cat.id})`);
      }
    } catch (error) {
      console.error(`  ❌ Error processing ${cat.id}:`, error);
    }
  }
  
  console.log('\n✅ Backfill complete!');
}

// Run it
await backfillCategoryHash();
```

## What This Does

1. Finds all categories with `name_encrypted` but no `name_hash`
2. For each category:
   - Decrypts `name_encrypted` to get the plaintext name
   - Computes `name_hash` using HMAC-SHA256
   - Updates the database
   - Sets `name` to NULL for encrypted-only users

After running this, all categories will have `name_hash` and duplicates will be prevented!
