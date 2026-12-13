export default function BrandLogo() {
  return (
    <img
      className="brand-logo"
      src={`${import.meta.env.BASE_URL}favicon.png`}
      alt=""
      aria-hidden="true"
    />
  );
}
