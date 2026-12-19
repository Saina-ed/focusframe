export function Diagram({ index }: { index: number }) {
  if (index === 0 || index === 5)
    return (
      <svg
        className="note-illustration"
        viewBox="0 0 250 50"
        role="img"
        aria-label="Sunlight is absorbed by a leaf"
      >
        <circle cx="35" cy="22" r="11" fill="none" stroke="currentColor" strokeWidth="1.5" />
        <path
          d="M35 5V1M35 43v4M18 22h-5M52 22h5M22 9l-3-3M48 35l3 3M48 9l3-3M22 35l-3 3M70 23h38m-5-4 5 4-5 4M131 39c-20-22-3-37 29-35 0 26-13 36-29 35Zm0 0 24-28"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
        />
        <text x="176" y="26">
          Light → energy
        </text>
      </svg>
    );
  if (index === 1)
    return (
      <svg
        className="note-illustration"
        viewBox="0 0 250 50"
        role="img"
        aria-label="Chloroplast with internal stacks"
      >
        <ellipse
          cx="70"
          cy="25"
          rx="44"
          ry="21"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
        />
        {[46, 67, 88].map((x) => (
          <g key={x}>
            {[17, 23, 29].map((y) => (
              <ellipse key={y} cx={x} cy={y} rx="8" ry="3" fill="none" stroke="currentColor" />
            ))}
          </g>
        ))}
        <text x="131" y="28">
          Chloroplast
        </text>
      </svg>
    );
  if (index === 7)
    return (
      <svg
        className="note-illustration"
        viewBox="0 0 250 50"
        role="img"
        aria-label="Rate rises then levels off as light increases"
      >
        <path
          d="M35 4v35h155M40 35Q75 7 113 9h70"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
        />
        <text x="78" y="49">
          Light intensity →
        </text>
      </svg>
    );
  return null;
}
