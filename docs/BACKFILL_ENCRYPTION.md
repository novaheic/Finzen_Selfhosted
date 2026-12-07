# Backfill Encryption for User

Before dropping plaintext columns, you need to ensure all data has encrypted versions.

## Steps to Backfill Encryption

### Step 1: Temporarily Remove from Encrypted-Only Mode

Edit `src/utils/encryption.ts` and **comment out** the user from `ENCRYPTED_ONLY_USERS`:

```typescript
const ENCRYPTED_ONLY_USERS = new Set([
  // 'YOUR_USER_UUID', // Temporarily disabled for backfill
  'YOUR_USER_UUID'
])
```

### Step 2: Log In as the User

1. Log in to the app as user `YOUR_USER_UUID`
2. Open browser DevTools console (F12)
3. Paste and run this script:

```javascript
// Backfill encryption for all user data
async function backfillEncryption() {
  console.log('🔐 Starting encryption backfill...');
  
  // Import required modules (assuming they're available globally or via window)
  const supabase = window.__SUPABASE_CLIENT__ || (await import('/src/supabase/client.ts')).supabase;
  const encryption = (await import('/src/utils/encryption.ts')).encryption;
  
  // Get user ID
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    console.error('❌ Not logged in!');
    return;
  }
  
  console.log(`👤 User ID: ${user.id}`);
  const userId = user.id;
  
  // Helper to encrypt and update
  async function encryptField(value, userId) {
    const key = await encryption.getUserKey(userId);
    return await encryption.encrypt(String(value), key);
  }
  
  // 1. Fix accounts
  console.log('\n📊 Backfilling accounts...');
  const { data: accounts } = await supabase
    .from('accounts')
    .select('*')
    .eq('user_id', userId);
  
  for (const account of accounts || []) {
    const updates = {};
    
    if (!account.name_encrypted && account.name) {
      updates.name_encrypted = await encryptField(account.name, userId);
    }
    if (!account.current_balance_encrypted && account.current_balance != null) {
      updates.current_balance_encrypted = await encryptField(account.current_balance, userId);
    }
    
    if (Object.keys(updates).length > 0) {
      await supabase.from('accounts').update(updates).eq('id', account.id);
      console.log(`   ✅ Fixed account: ${account.name}`);
    }
  }
  
  // 2. Fix transactions
  console.log('\n💸 Backfilling transactions (this may take a while)...');
  const { data: transactions } = await supabase
    .from('transactions')
    .select('*')
    .eq('user_id', userId);
  
  let txFixed = 0;
  for (const tx of transactions || []) {
    const updates = {};
    
    if (!tx.amount_encrypted && tx.amount != null) {
      updates.amount_encrypted = await encryptField(tx.amount, userId);
    }
    if (!tx.fiat_amount_encrypted && tx.fiat_amount != null) {
      updates.fiat_amount_encrypted = await encryptField(tx.fiat_amount, userId);
    }
    if (!tx.payee_encrypted && tx.payee) {
      updates.payee_encrypted = await encryptField(tx.payee, userId);
    }
    if (!tx.memo_encrypted && tx.memo) {
      updates.memo_encrypted = await encryptField(tx.memo, userId);
    }
    if (!tx.asset_quantity_encrypted && tx.asset_quantity != null) {
      updates.asset_quantity_encrypted = await encryptField(tx.asset_quantity, userId);
    }
    
    if (Object.keys(updates).length > 0) {
      await supabase.from('transactions').update(updates).eq('id', tx.id);
      txFixed++;
      if (txFixed % 10 === 0) console.log(`   ... ${txFixed} transactions fixed`);
    }
  }
  console.log(`   ✅ Fixed ${txFixed} transactions`);
  
  // 3. Fix budget categories
  console.log('\n📁 Backfilling budget categories...');
  const { data: categories } = await supabase
    .from('budget_categories')
    .select('*')
    .eq('user_id', userId);
  
  for (const cat of categories || []) {
    if (!cat.name_encrypted && cat.name) {
      const encrypted = await encryptField(cat.name, userId);
      await supabase.from('budget_categories').update({ name_encrypted: encrypted }).eq('id', cat.id);
      console.log(`   ✅ Fixed category: ${cat.name}`);
    }
  }
  
  // 4. Fix transaction tags
  console.log('\n🏷️  Backfilling transaction tags...');
  const { data: tags } = await supabase
    .from('transaction_tags')
    .select('*')
    .eq('user_id', userId);
  
  for (const tag of tags || []) {
    if (!tag.tag_name_encrypted && tag.tag_name) {
      const encrypted = await encryptField(tag.tag_name, userId);
      await supabase.from('transaction_tags').update({ tag_name_encrypted: encrypted }).eq('id', tag.id);
      console.log(`   ✅ Fixed tag: ${tag.tag_name}`);
    }
  }
  
  console.log('\n✅ Encryption backfill complete!');
  console.log('   Now you can re-enable encrypted-only mode and drop plaintext columns.');
}

// Run it
await backfillEncryption();
```

### Step 3: Re-enable Encrypted-Only Mode

After backfill is complete, uncomment the user in `src/utils/encryption.ts`:

```typescript
const ENCRYPTED_ONLY_USERS = new Set([
  'YOUR_USER_UUID', // Re-enabled after backfill
  'YOUR_USER_UUID'
])
```

### Step 4: Run the Migration

Now you can safely run the migration to drop plaintext columns:

```bash
supabase db push
```

## Verification

After running the migration, verify everything still works:

1. ✅ Dashboard loads
2. ✅ Accounts show correct names and balances
3. ✅ Transactions show correct amounts and payees
4. ✅ Budget categories display properly
5. ✅ Charts render correctly
6. ✅ Can create new transactions
7. ✅ Can edit existing transactions
8. ✅ Can rename accounts/categories

If anything doesn't work, you've found a bug in the encryption system that needs fixing!
