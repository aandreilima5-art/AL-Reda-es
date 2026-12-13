export default function WhatsAppFloat() {
  const phone = "5581997231722";
  const message = encodeURIComponent("Olá! Gostaria de informações sobre a Redações S.A.");
  return (
    <a
      href={`https://wa.me/${phone}?text=${message}`}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Fale com a Redações S.A. pelo WhatsApp"
      title="Fale conosco pelo WhatsApp"
      style={{ position: "fixed", right: "1.25rem", bottom: "1.25rem", zIndex: 100 }}
      className="flex h-14 w-14 items-center justify-center rounded-full bg-[#25D366] text-white shadow-[0_8px_24px_rgba(0,0,0,.35)] transition-transform duration-200 hover:scale-110 focus:outline-none focus:ring-4 focus:ring-[#25D366]/40 sm:bottom-7 sm:right-7"
    >
      <svg viewBox="0 0 32 32" width="30" height="30" fill="currentColor" aria-hidden="true">
        <path d="M16.02 3.2A12.7 12.7 0 0 0 5.1 22.37L3.3 28.8l6.58-1.73A12.7 12.7 0 1 0 16.02 3.2Zm0 23.1c-1.9 0-3.76-.5-5.4-1.45l-.39-.23-3.9 1.02 1.04-3.8-.25-.4a10.38 10.38 0 1 1 8.9 4.86Zm5.7-7.78c-.31-.16-1.84-.91-2.13-1.02-.29-.1-.5-.16-.71.16-.21.31-.81 1.02-.99 1.23-.18.21-.36.23-.67.08-.31-.16-1.31-.48-2.5-1.53-.92-.82-1.54-1.84-1.72-2.15-.18-.31-.02-.48.14-.64.14-.14.31-.36.47-.54.16-.18.21-.31.31-.52.1-.21.05-.39-.03-.55-.08-.16-.71-1.7-.97-2.33-.25-.61-.51-.53-.71-.54h-.6c-.21 0-.55.08-.84.39-.29.31-1.1 1.07-1.1 2.61s1.12 3.03 1.28 3.24c.16.21 2.2 3.36 5.33 4.71.74.32 1.32.51 1.77.65.74.24 1.41.21 1.94.13.59-.09 1.84-.75 2.1-1.49.26-.73.26-1.36.18-1.49-.08-.13-.29-.21-.6-.37Z"/>
      </svg>
    </a>
  );
}
