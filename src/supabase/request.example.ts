/**
 * EXAMPLE FILE - Demonstrates type-safe usage of supabaseRequest
 * This file is for documentation only and can be deleted
 */

import { supabaseRequest } from './request'

// Example 1: Normal usage - returns just the data
export async function example1() {
  const users = await supabaseRequest<Array<{ id: string; name: string }>>(
    client => client.from('users').select('id, name'),
    { context: 'example.getUsers' }
  )

  // TypeScript knows: users is Array<{ id: string; name: string }> | null
  users?.forEach(user => {
    console.log(user.name) // ✅ Type-safe access
  })
}

// Example 2: With returnResponse - returns full response object
export async function example2() {
  const response = await supabaseRequest<Array<{ id: string; name: string }>>(
    client => client.from('users').select('id, name'),
    { context: 'example.getUsers', returnResponse: true }
  )

  // TypeScript knows: response is SupabaseFullResponse<Array<{ id: string; name: string }>>
  if (response.error) {
    console.error('Error:', response.error)
  } else if (response.data) {
    response.data.forEach(user => {
      console.log(user.name) // ✅ Type-safe access
    })
  }

  console.log('Status:', response.status) // ✅ Type-safe access to status
}

// Example 3: Type inference works perfectly
export async function example3() {
  // returnResponse: false (default) -> returns T | null
  const _data1 = await supabaseRequest(
    client => client.from('users').select('*')
  )
  // _data1 is inferred as the data type (nullable)
  void _data1

  // returnResponse: true -> returns SupabaseFullResponse<T>
  const _data2 = await supabaseRequest(
    client => client.from('users').select('*'),
    { returnResponse: true }
  )
  // _data2 is inferred as { data: T | null, error, status, statusText }
  void _data2
}
