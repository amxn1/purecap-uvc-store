import Link from "next/link";

export default function NotFound() {
  return <section className="container page-section"><div className="empty"><h1>Page not found</h1><p>Browse the collection or return home.</p><Link href="/" className="button">Back to PureCap</Link></div></section>;
}
