export type MenuProduct = {
  id: string
  name: string
  description: string
  priceCents: number
  pricePerUnit: boolean
  dozenPriceCents: number | null
  image: string | null
  note: string | null
  favorite: boolean
  visible: boolean
  position: number
  categoryId?: string
}
export type MenuCategory = { id: string; name: string; favorite: boolean; position: number }
export type AdminCategory = MenuCategory & { items: MenuProduct[] }
export type AdminCategorySummary = MenuCategory & { productCount: number; revision: string }
export type ProductInput = { name: string; description: string; priceCents: number; pricePerUnit: boolean; dozenPriceCents: number | null; image: string | null }
export type QrSettings = { menuUrl: string; ssid: string; security: 'WPA' | 'WEP' | 'nopass'; password: string }

const currency = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', minimumFractionDigits: 0, maximumFractionDigits: 2 })
export function formatPrice(cents: number) { return currency.format(cents / 100) }
export function thumbnailUrl(image: string) {
  return /^\/api\/menu\/photos\/[0-9a-f-]{36}$/i.test(image) ? `${image}?size=thumb` : image
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(path, { credentials: 'same-origin', ...options })
  if (!response.ok) {
    const body = await response.json().catch(() => null) as { error?: string } | null
    throw new Error(body?.error ?? 'No se pudo conectar. Intentá nuevamente.')
  }
  return response.status === 204 ? undefined as T : await response.json() as T
}
function write<T>(path: string, method: 'POST' | 'PATCH', body: object) {
  return request<T>(path, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
}
export const menuApi = {
  categories: (signal?: AbortSignal) => request<MenuCategory[]>('/api/menu/categories', { signal }),
  products: (id: string, signal?: AbortSignal) => request<MenuProduct[]>(`/api/menu/categories/${encodeURIComponent(id)}/products`, { signal }),
  admin: (signal?: AbortSignal) => request<AdminCategory[]>('/api/admin/menu', { signal }),
  adminCategories: (signal?: AbortSignal) => request<AdminCategorySummary[]>('/api/admin/menu/categories', { signal }),
  adminProducts: (id: string, offset = 0, signal?: AbortSignal) => request<MenuProduct[]>(`/api/admin/menu/categories/${encodeURIComponent(id)}/products?offset=${offset}`, { signal }),
  searchAdminProducts: (categoryId: string, q: string, offset = 0, signal?: AbortSignal) => request<{ items: MenuProduct[]; total: number }>(`/api/admin/menu/products?${new URLSearchParams({ categoryId, q, offset: String(offset) })}`, { signal }),
  createCategory: (name: string) => write<AdminCategory>('/api/admin/menu/categories', 'POST', { name }),
  updateCategory: (id: string, body: Partial<Pick<MenuCategory, 'name' | 'favorite'>>) => write<MenuCategory>(`/api/admin/menu/categories/${encodeURIComponent(id)}`, 'PATCH', body),
  deleteCategory: (id: string, expectedIds: string[]) => request<{ cleanupPending: boolean }>(`/api/admin/menu/categories/${encodeURIComponent(id)}`, { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ expectedIds }) }),
  deleteCategoryRevision: (id: string, expectedRevision: string) => request<{ cleanupPending: boolean }>(`/api/admin/menu/categories/${encodeURIComponent(id)}`, { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ expectedRevision }) }),
  createProduct: (categoryId: string, body: ProductInput) => write<MenuProduct>('/api/admin/menu/products', 'POST', { categoryId, ...body }),
  updateProduct: (id: string, body: Partial<ProductInput & Pick<MenuProduct, 'favorite' | 'visible' | 'categoryId'>>) => write<MenuProduct & { cleanupPending: boolean }>(`/api/admin/menu/products/${encodeURIComponent(id)}`, 'PATCH', body),
  deleteProduct: (id: string) => request<{ cleanupPending: boolean }>(`/api/admin/menu/products/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  move: (kind: 'categories' | 'products', id: string, direction: 'up' | 'down') => write<void>(`/api/admin/menu/${kind}/${encodeURIComponent(id)}/move`, 'POST', { direction }),
  uploadPhoto: (file: File) => request<{ url: string }>('/api/admin/menu/photos', { method: 'POST', headers: { 'Content-Type': file.type }, body: file }),
  qr: (signal?: AbortSignal) => request<QrSettings>('/api/admin/menu/qr', { signal }),
  saveQr: (settings: QrSettings) => write<void>('/api/admin/menu/qr', 'PATCH', settings),
}
