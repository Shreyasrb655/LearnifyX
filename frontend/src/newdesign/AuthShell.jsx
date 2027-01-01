import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { ArrowLeft, Layers } from 'lucide-react';
import { chosenSubject, withSubject } from '../services/subjectChoice.js';
import Crew from './Crew.jsx';

const SECRET = 'input[type=password], input[autocomplete*=password], #login-password';
/** Hide the eyes? While a password field or its show/hide button is in use, and as long as a password is shown. Only where the cursor is and the kind of the field is looked at, never what is in it. */
function looksAway(card) {
  const at = document.activeElement; const fields = [...card.querySelectorAll(SECRET)];
  return fields.some((f) => f === at || f.type === 'text' || (at?.tagName === 'BUTTON' && f.parentElement.contains(at)));
}

/** Around the present sign-in, sign-up and password forms: the forms themselves and what they send stay as they are. */
export default function AuthShell({ title, subtitle, children, footerText, footerLinkText, footerLinkTo }) {
  const [hide, setHide] = useState(false); const card = useRef(null); const { search } = useLocation(); const subject = chosenSubject(search);
  useEffect(() => {
    let raf; const look = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { if (card.current) setHide(looksAway(card.current)); }); };
    const c = card.current; const on = ['focusin', 'focusout', 'click']; on.forEach((k) => c.addEventListener(k, look)); look();
    return () => { cancelAnimationFrame(raf); on.forEach((k) => c.removeEventListener(k, look)); };
  }, []);
  return (
    <div className="lx auth-page" data-testid="new-auth">
      <div className="night">
        <header className="bar wrap"><Link className="logo" to="/" aria-label="LearnifyX home"><Layers aria-hidden="true" />Learnify<span>X</span></Link><Link to="/"><ArrowLeft aria-hidden="true" /> Home</Link></header>
        <div className="auth wrap">
          <div className="auth-crew"><h2>Meet your study crew.</h2><Crew hide={hide} /></div>
          <div className="nd-light auth-card auth-scope" ref={card}>
            <h1>{title}</h1>{subtitle && <p className="sub">{subtitle}</p>}
            <div className="mt-6">{children}</div>
            {(footerText || footerLinkText) && <p className="foot">{footerText} <Link to={withSubject(footerLinkTo, subject)}>{footerLinkText}</Link></p>}
          </div>
        </div>
      </div>
    </div>
  );
}
