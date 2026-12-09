import { useCallback, useEffect, useRef, useState } from 'react'

export type SortablePosition = { group: string; index: number }

export function usePointerSort(
  onReorder: (group: string, fromIndex: number, toIndex: number) => void
) {
  const [dragging, setDragging] = useState<SortablePosition | null>(null)
  const [dragOver, setDragOver] = useState<SortablePosition | null>(null)
  const draggingRef = useRef<SortablePosition | null>(null)
  const dragOverRef = useRef<SortablePosition | null>(null)
  const onReorderRef = useRef(onReorder)

  useEffect(() => {
    onReorderRef.current = onReorder
  }, [onReorder])

  const updateOverFromPoint = useCallback((clientX: number, clientY: number) => {
    const drag = draggingRef.current
    if (!drag) return
    const el = document.elementFromPoint(clientX, clientY)
    const row = el?.closest('[data-sortable-row]') as HTMLElement | null
    if (!row) return
    const group = row.dataset.sortableGroup
    const index = Number(row.dataset.sortableIndex)
    if (group === drag.group && !Number.isNaN(index) && index !== drag.index) {
      const next = { group, index }
      dragOverRef.current = next
      setDragOver(next)
    }
  }, [])

  const finishSort = useCallback(() => {
    const drag = draggingRef.current
    const over = dragOverRef.current
    if (drag && over && drag.group === over.group && drag.index !== over.index) {
      onReorderRef.current(drag.group, drag.index, over.index)
    }
    draggingRef.current = null
    dragOverRef.current = null
    setDragging(null)
    setDragOver(null)
  }, [])

  const startSort = useCallback((e: React.PointerEvent, group: string, index: number) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    e.preventDefault()
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    const pos = { group, index }
    draggingRef.current = pos
    dragOverRef.current = pos
    setDragging(pos)
    setDragOver(pos)
  }, [])

  useEffect(() => {
    if (!dragging) return
    document.body.classList.add('sortable-dragging')

    const onPointerMove = (e: PointerEvent) => {
      e.preventDefault()
      updateOverFromPoint(e.clientX, e.clientY)
    }
    const onPointerEnd = () => finishSort()

    window.addEventListener('pointermove', onPointerMove, { passive: false })
    window.addEventListener('pointerup', onPointerEnd)
    window.addEventListener('pointercancel', onPointerEnd)

    return () => {
      document.body.classList.remove('sortable-dragging')
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerup', onPointerEnd)
      window.removeEventListener('pointercancel', onPointerEnd)
    }
  }, [dragging, updateOverFromPoint, finishSort])

  const isDragging = useCallback(
    (group: string, index: number) =>
      dragging?.group === group && dragging.index === index,
    [dragging]
  )

  const isDragOver = useCallback(
    (group: string, index: number) =>
      dragOver?.group === group && dragOver.index === index,
    [dragOver]
  )

  const rowProps = useCallback(
    (group: string, index: number) => ({
      'data-sortable-row': true as const,
      'data-sortable-group': group,
      'data-sortable-index': index,
    }),
    []
  )

  return { startSort, isDragging, isDragOver, rowProps }
}
