import { useState } from 'react';
import { Link } from 'react-router';
import { ArrowLeft, Layers } from 'lucide-react';
import Crew from './Crew.jsx';

const isPassword = (el) => el?.matches?.('input[type=password], input[autocomplete*=password], #login-password');

/** Around the present sign-in, sign-up and password forms: the forms themselves and what they send stay as they are. */
export default function AuthShell({ title, subtitle, children, footerText, footerLinkText, footerLinkTo }) {
  const [hide, setHide] = useState(false);
  return (
    <div className="lx auth-page" data-testid="new-auth">
      <div className="night">
        <header className="bar wrap"><Link className="logo" to="/" aria-label="LearnifyX home"><Layers aria-hidden="true" />Learnify<span>X</span></Link><Link to="/"><ArrowLeft aria-hidden="true" /> Home</Link></header>
        <div className="auth wrap">
          <div className="auth-crew"><h2>Meet your study crew.</h2><Crew hide={hide} /></div>
          <div className="nd-light auth-card auth-scope" onFocus={(e) => setHide(isPassword(e.target))} onBlur={() => setHide(false)}>
            <h1>{title}</h1>{subtitle && <p className="sub">{subtitle}</p>}
            <div className="mt-6">{children}</div>
            {(footerText || footerLinkText) && <p className="foot">{footerText} <Link to={footerLinkTo}>{footerLinkText}</Link></p>}
          </div>
        </div>
      </div>
    </div>
  );
}
