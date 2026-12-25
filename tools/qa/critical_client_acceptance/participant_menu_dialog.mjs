// The native controlled kick boundary's guarded confirmation-dialog capture (issue #963 U09 B):
// the browser confirmation dialog is the one page interaction the boundary does not own directly,
// and packet 12's crash analysis found its unguarded void settle — plus a settle on a late-closed
// dialog — as a secondary unhandled-rejection source that crashes the run and masks the real
// first assertion. One owner for the capture contract: every dialog message is recorded in order,
// the settle is guarded so a refused mutation still surfaces through the captured-request
// assertions, a lost settle is counted and never thrown, and the action is the boundary's
// explicit per-phase decision — never guessed from the dialog itself. Covered natively by
// participant_menu_dialog.test.mjs; import-free like the hold lifecycle it belongs to.
export function createDialogCapture() {
  const messages = []
  let dialogAction = 'accept'
  let dialogSettlesLost = 0
  const onDialog = dialog => {
    messages.push(dialog.message())
    // The confirmation settle is guarded: a late-closed dialog can never replace the primary
    // failure, and a refused mutation still surfaces through the captured-request assertions.
    const settled = dialogAction === 'accept' ? dialog.accept() : dialog.dismiss()
    settled.catch(() => { dialogSettlesLost += 1 })
  }
  return {
    messages,
    onDialog,
    setAction: next => { dialogAction = next },
    settleLosses: () => dialogSettlesLost,
  }
}