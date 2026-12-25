import { Link } from 'react-router-dom';
import { SEO } from '@/components/shared/SEO';
import { Container } from '@/components/ui/Container';

export default function NotFound() {
  return <>
    <SEO title="Page not found" description="This ApplyOne page could not be found." indexable={false} />
    <Container className="py-24 max-w-3xl space-y-5">
      <p className="text-sm font-semibold text-primary">404</p>
      <h1 className="text-3xl font-bold">Page not found</h1>
      <p>The requested page does not exist. Return to ApplyOne or browse current career resources.</p>
      <div className="flex flex-wrap gap-5">
        <Link to="/" className="text-primary underline">Home</Link>
        <Link to="/jobs" className="text-primary underline">Browse jobs</Link>
        <Link to="/blog" className="text-primary underline">Career guides</Link>
      </div>
    </Container>
  </>;
}
