// The composition boundary's temporary participant-surface presentation (issue #963 U09 B packet 6
// views): a direct message or an open panel unmounts the persistent members panel, but the voice
// tree stays visible and its rows stay real and authorized. The root can present the very same
// panel once — temporarily, reachable and single — for the duration of a surface session; this
// leaf owns only that transient state and its two honest ends: the drawer session ending (the
// surface closed or a refusal rolled the session back) and the persistent surface taking over
// (the view returned to the normal workspace). The bridge owns every hand-off decision; this leaf
// never authorizes, never opens a surface any other way and never outlives its presentation.
import { ref, watch, type Ref } from 'vue'

export function createSurfaceOverlay(surfaceMounted: Readonly<Ref<boolean>>, membersOpen: Ref<boolean>) {
  const active = ref(false)
  watch(surfaceMounted, (mounted) => { if (mounted) active.value = false })
  watch(membersOpen, (open) => { if (!open) active.value = false })
  function request(): boolean {
    if (surfaceMounted.value) return true
    active.value = true
    return true
  }
  return { active, request }
}