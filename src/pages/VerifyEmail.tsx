import { Link } from 'react-router-dom';
import { ROUTES } from '@/config/appConfig';
import { Button } from '@/components/ui/Button';
import { SEO } from '@/components/shared/SEO';

export default function VerifyEmail() {
  return <>
    <SEO title="Email verification" description="Email verification availability in ApplyOne." />
    <div className="space-y-5 text-center">
      <div className="mx-auto h-12 w-12 rounded-full bg-blue-50 dark:bg-blue-950/30 flex items-center justify-center text-2xl" aria-hidden="true">✉</div>
      <h2 className="text-2xl font-bold tracking-tight">Email verification unavailable</h2>
      <p className="text-sm text-text-secondary-light dark:text-text-secondary-dark">This instance has no configured email-verification delivery service. No verification message has been sent. You can sign in with your registered email and password; this does not verify your email address ownership.</p>
      <Link to={ROUTES.LOGIN} className="block"><Button className="w-full">Back to sign in</Button></Link>
    </div>
  </>;
}
