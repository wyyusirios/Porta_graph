export function SearchField({ label, placeholder, value, onChange }) {
  return (
    <label className="search-field">
      <span className="sr-only">{label}</span>
      <span aria-hidden="true">&gt;</span>
      <input type="search" value={value} placeholder={placeholder} onChange={(event) => onChange(event.target.value)} />
    </label>
  )
}
