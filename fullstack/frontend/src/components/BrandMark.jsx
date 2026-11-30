// The app's mark: three jars on a shelf at different levels, like stock running down.
export default function BrandMark({ size = 34 }) {
  return (
    <svg className="brand-mark" width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <rect width="32" height="32" rx="8" fill="#c17a3d" />
      <rect x="6.5" y="11" width="5" height="13" rx="1.5" fill="#1c1b19" />
      <rect x="13.5" y="7" width="5" height="17" rx="1.5" fill="#1c1b19" />
      <rect x="20.5" y="15" width="5" height="9" rx="1.5" fill="#1c1b19" />
      <rect x="5" y="25" width="22" height="1.8" rx="0.9" fill="#1c1b19" />
    </svg>
  )
}
