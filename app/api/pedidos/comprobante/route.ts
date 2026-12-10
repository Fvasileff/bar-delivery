import { NextResponse } from 'next/server'
import { z } from 'zod'
import { getSupabaseAdminClient } from '@/lib/supabase-server'

const MAX_TAMANIO = 5 * 1024 * 1024

const extensionesPorMime: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'application/pdf': 'pdf',
}

const solicitudSchema = z.object({
  contentType: z.string().trim().min(1),
  size: z.coerce.number().int().positive().max(MAX_TAMANIO),
})

export async function POST(request: Request) {
  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Body inválido' }, { status: 400 })
  }

  const parsed = solicitudSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'El comprobante debe ser una imagen o PDF de hasta 5 MB' },
      { status: 400 }
    )
  }

  const extension = extensionesPorMime[parsed.data.contentType]
  if (!extension) {
    return NextResponse.json(
      { error: 'El comprobante debe ser una imagen o un PDF' },
      { status: 400 }
    )
  }

  const path = `pedidos/${crypto.randomUUID()}.${extension}`
  const supabase = getSupabaseAdminClient()

  const { data, error } = await supabase.storage
    .from('comprobantes')
    .createSignedUploadUrl(path)

  if (error || !data) {
    console.error('Error creando URL firmada del comprobante:', error)
    return NextResponse.json(
      { error: 'No se pudo preparar la subida del comprobante' },
      { status: 500 }
    )
  }

  return NextResponse.json({ path: data.path, token: data.token })
}
