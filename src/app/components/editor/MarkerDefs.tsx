/** Custom x / o arrowheads referenced as markerStart/markerEnd ids. */
export function MarkerDefs() {
  return (
    <svg style={{ position: 'absolute', width: 0, height: 0 }} aria-hidden>
      <defs>
        <marker id="merman-cross" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="11" markerHeight="11" orient="auto-start-reverse" markerUnits="userSpaceOnUse">
          <path d="M1,1L9,9M9,1L1,9" stroke="#6b7280" strokeWidth="2" />
        </marker>
        <marker id="merman-circle" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="10" markerHeight="10" orient="auto-start-reverse" markerUnits="userSpaceOnUse">
          <circle cx="5" cy="5" r="4" fill="#fff" stroke="#6b7280" strokeWidth="1.5" />
        </marker>
      </defs>
    </svg>
  );
}
