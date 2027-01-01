import { useState } from 'react';
import { Link } from 'react-router';
import { ArrowRight, ClipboardCheck, GraduationCap, Layers, Map, Menu, Moon, Sparkles, Sun, X } from 'lucide-react';
import campus from './rive/campus.riv?url';
import RivePic from './RivePic.jsx';
import Crew from './Crew.jsx';
import { AI, DBMS, lookOf } from './topics.js';
import { withSubject } from '../services/subjectChoice.js';
import { useAuth } from '../hooks/useAuth';

const GUIDE = [
  ['Find your starting point', 'Take one evaluation test for a subject. Steve asks up to three questions about each topic, and every topic gets its own level. It is not for marks.', ClipboardCheck, AI['Informed Search and Heuristics'].file],
  ['Follow your learning path', 'See the topics of your subject in order. Open one to learn it, or look ahead. Your dashboard keeps your next lesson in view.', Map, DBMS['The Relational Model and ER Modelling'].file],
  ['Learn by doing', 'Guess what will happen, watch one step at a time, then do it yourself. Steve gives a hint when you need one.', Sparkles, AI['Problem Solving and Search'].file],
  ['Check what you understood', 'Solve new problems after each topic. If an idea is missing, you see which one, and you practise that.', GraduationCap, AI['Introduction to Machine Learning'].file],
];

/** The new home page. The campus follows the pointer a little. */
export default function Home() {
  const { user } = useAuth(); const [day, setDay] = useState(false); const [step, setStep] = useState(0); const [ai, setAi] = useState(false); const [n, setN] = useState(0); const [menu, setMenu] = useState(false);
  const names = Object.keys(ai ? AI : DBMS); const look = lookOf(names[n]); const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const jump = (id) => { setMenu(false); document.getElementById(id)?.scrollIntoView({ behavior: calm ? 'auto' : 'smooth' }); };
  const move = (e) => { if (calm || e.pointerType === 'touch') return; const b = e.currentTarget.getBoundingClientRect(); e.currentTarget.style.setProperty('--px', ((e.clientX - b.left) / b.width - 0.5).toFixed(3)); e.currentTarget.style.setProperty('--py', ((e.clientY - b.top) / b.height - 0.5).toFixed(3)); };
  const home = user ? (user.role === 'ADMIN' ? '/admin/monitor' : '/dashboard') : null; const [, StepText, , pic] = GUIDE[step];
  return (
    <div className={`lx ${day ? 'day' : ''}`} data-testid="new-home">
      <div className="night" onPointerMove={move}>
        <header className="bar wrap">
          <Link className="logo" to="/" aria-label="LearnifyX home"><Layers aria-hidden="true" />Learnify<span>X</span></Link>
          <nav className={`links ${menu ? 'open' : ''}`} aria-label="On this page"><button type="button" onClick={() => jump('how')}>How it works</button><button type="button" onClick={() => jump('topics')}>Explore topics</button><button type="button" onClick={() => jump('crew')}>Meet the crew</button></nav>
          <div className="controls">
            <button type="button" aria-label={day ? 'Night sky' : 'Day sky'} onClick={() => setDay(!day)}>{day ? <Moon /> : <Sun />}</button>
            {home ? <Link className="mint" to={home}>My dashboard</Link> : <><Link to="/login">Sign in</Link><Link className="mint" to="/register">Get started</Link></>}
            <button type="button" className="menu" aria-label="Menu" aria-expanded={menu} onClick={() => setMenu(!menu)}>{menu ? <X /> : <Menu />}</button>
          </div>
        </header>
        <div className="lead wrap">
          <div className="copy">
            <h1>Learn by<br /><span>doing.</span></h1>
            <p>Trace an algorithm. Build a query. See why each step works, with lessons that start at your level.</p>
            <div className="actions">{home ? <Link className="mint" to={home}>Go on learning <ArrowRight aria-hidden="true" /></Link> : <><Link className="mint" to="/register">Start learning <ArrowRight aria-hidden="true" /></Link><Link className="ghost" to="/login">I have an account</Link></>}</div>
          </div>
          <div className="campus"><RivePic src={campus} still={1.5} label="A floating campus with a clock tower, trees and waterfalls" /></div>
        </div>
      </div>
      <div className="info">
        <section className="wrap intro" id="how">
          <h2>One subject. Your own pace.</h2>
          <div className="steps">{GUIDE.map(([name, , Icon], i) => <button key={name} type="button" aria-pressed={step === i} onClick={() => setStep(i)}><Icon aria-hidden="true" />{name}</button>)}</div>
          <div className="storycard" key={step}><div><h3>{GUIDE[step][0]}</h3><p>{StepText}</p><button type="button" onClick={() => setStep((step + 1) % 4)}>{step === 3 ? 'Back to the start' : `Next: ${GUIDE[step + 1][0]}`} <ArrowRight aria-hidden="true" /></button></div><RivePic src={pic} /></div>
        </section>
        <section className="wrap tour" id="topics">
          <div className="island" style={{ background: `linear-gradient(${look.sky}, ${look.light})` }}><RivePic key={names[n]} src={look.file} label={`Animation for ${names[n]}`} /></div>
          <div>
            <div className="nums"><button type="button" aria-pressed={!ai} onClick={() => { setAi(false); setN(0); }}>DBMS</button><button type="button" aria-pressed={ai} onClick={() => { setAi(true); setN(0); }}>Introduction to AI</button></div>
            <h2>{names[n]}</h2><p>{look.ask}</p>
            <div className="nums round" role="group" aria-label="Topics">{names.map((t, i) => <button key={t} type="button" aria-label={t} aria-pressed={i === n} onClick={() => setN(i)}>{i + 1}</button>)}</div>
            <Link className="purple" to={withSubject(home === '/admin/monitor' ? home : home ?? '/register', home === '/admin/monitor' ? null : ai ? 'ai' : 'dbms')}>{home ? 'Open my dashboard' : 'Start with this subject'} <ArrowRight aria-hidden="true" /></Link>
          </div>
        </section>
        <section className="wrap buddy" id="crew"><div><h2>A hint when you need it.</h2><p>Steve and his friends help you spot a missed step and try again. Move the pointer: they are watching.</p>{!home && <Link className="mint" to="/register">Get started <ArrowRight aria-hidden="true" /></Link>}</div><Crew /></section>
        <footer>© {new Date().getFullYear()} LearnifyX</footer>
      </div>
    </div>
  );
}
