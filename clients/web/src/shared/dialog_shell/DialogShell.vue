<!-- Geometry-only shared dialog shell: pinned header/footer regions and a bounded body scroller.
     Consumers own the modal element, lifecycle, focus containment and all domain state. -->
<template>
  <header class="dialog-shell__header"><slot name="header" /></header>
  <div class="dialog-shell__body"><slot /></div>
  <footer class="dialog-shell__footer"><slot name="footer" /></footer>
</template>