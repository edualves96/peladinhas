/** The phone's own share menu, or WhatsApp in a browser that doesn't have one. */
export async function shareLink(title: string, text: string, url: string) {
  if (navigator.share) {
    await navigator.share({ title, text, url }).catch(() => undefined)
  } else {
    window.open(`https://wa.me/?text=${encodeURIComponent(`${text}: ${url}`)}`, '_blank', 'noopener')
  }
}
