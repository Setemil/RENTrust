// A small drawn up-right arrow after a link that leaves RENTrust for another site (it opens in a
// new tab). It takes the link's colour and scales with its text.
export default function ExternalArrow() {
  return (
    <svg
      width="0.6em"
      height="0.6em"
      viewBox="0 0 10 10"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      aria-hidden="true"
      style={{ marginLeft: "0.35em", verticalAlign: "0.05em" }}
    >
      <path d="M2 8 8 2M3 2h5v5" />
    </svg>
  );
}
