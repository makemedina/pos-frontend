import './palomita.css';

// Palomita SVG que se "dibuja" al aparecer (stroke-dashoffset).
// Con `circulo` se dibuja primero el aro y luego la palomita.
export function Palomita({
  size = 18,
  circulo = false,
  color,
  animar = true,
  className,
  etiqueta,
}: {
  size?: number;
  circulo?: boolean;
  color?: string;
  animar?: boolean;
  className?: string;
  etiqueta?: string;
}) {
  const clases = ['palomita', animar ? 'palomita-anima' : '', circulo ? 'palomita-con-circulo' : '', className ?? '']
    .filter(Boolean)
    .join(' ');
  return (
    <svg
      className={clases}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color ?? 'currentColor'}
      strokeWidth={2.2}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...(etiqueta ? { role: 'img', 'aria-label': etiqueta } : { 'aria-hidden': true })}
    >
      {circulo && <circle className="palomita-circulo" cx="12" cy="12" r="10" pathLength={1} />}
      <path className="palomita-trazo" d="M5 12.5l4.2 4.2L19 7" pathLength={1} />
    </svg>
  );
}
