"use client";

import { motion, useReducedMotion } from "motion/react";
import { useId } from "react";

const poses = {
  idle: { y: [0, -3, 0], rotate: [0, 0, 0] },
  listening: { y: [0, -2, 0], rotate: [-6, -3, -6] },
  speaking: { y: [0, -5, 0], rotate: [1, -2, 1] },
  calling: { y: [0, -2, 0], rotate: [-2, 2, -2] },
  finished: { y: [0, -6, 0], rotate: [0, 4, 0] },
};

export function VoicePortrait({state="idle",level=0}:{state?:"idle"|"listening"|"speaking";level?:number}) {
  const reduced = useReducedMotion();
  const intensity = reduced ? 0 : Math.min(1,level*2.5);
  const bars = [7,12,20,11,28,42,23,14,34,52,76,48,25,37,18,10];
  const wave = <div className="voice-wave" aria-hidden="true">
    {bars.map((height,i)=><i key={i} style={{height:height*(0.62+intensity*.65)+"%",opacity:.18+i*.047,
      animationDelay:(-i*.37)+"s"}}/>)}
  </div>;
  return <div className="voice-portrait" data-state={state}>
    {wave}<Mascot state={state} level={intensity}/>{wave}
  </div>;
}

export function Mascot({ state = "idle", level=0 }: { state?: keyof typeof poses; level?:number }) {
  const id = useId();
  const reduced = useReducedMotion();
  return (
    <svg aria-hidden="true" viewBox="0 0 240 176" className="mascot">
      <defs>
        <linearGradient id={id+"body"} x2=".35" y2="1">
          <stop stopColor="white"/><stop offset=".65" stopColor="#fffeff"/>
          <stop offset="1" stopColor="#e1ddee"/>
        </linearGradient>
        <linearGradient id={id+"band"} x2=".3" y2="1">
          <stop stopColor="#a28aff"/><stop offset=".5" stopColor="#794bff"/><stop offset="1" stopColor="#4923bd"/>
        </linearGradient>
        <linearGradient id={id+"face"} x2="0" y2="1">
          <stop stopColor="#39354b"/><stop offset="1" stopColor="#161426"/>
        </linearGradient>
        <filter id={id+"blur"}><feGaussianBlur stdDeviation="3"/></filter>
      </defs>
      <ellipse cx="120" cy="164" rx="56" ry="5" fill="#362556" opacity=".13" filter={`url(#${id}blur)`}/>
      <motion.g animate={reduced ? {y:0,rotate:0} : poses[state]}
        transition={{duration: state === "idle" ? 4 : 1.5, repeat: state === "finished" ? 0 : Infinity, ease:"easeInOut"}}>
        <path d="M55 95C46 -9 194 -9 185 95" fill="none" stroke="#372363" strokeWidth="15"/>
        <path d="M55 89C46 -12 194 -12 185 89" fill="none" stroke={`url(#${id}band)`} strokeWidth="12"/>
        <rect x="54" y="41" width="132" height="112" rx="34" fill={`url(#${id}body)`} stroke="#d6d0df" strokeWidth="2"/>
        <path d="M62 79Q64 56 86 54H151Q169 54 177 69" fill="none" stroke="#f4f1fa" strokeWidth="3"/>
        <rect x="68" y="68" width="104" height="64" rx="26" fill="#cec9df"/>
        <rect x="69" y="70" width="102" height="60" rx="25" fill={`url(#${id}face)`}/>
        <g stroke="#ceff76" strokeLinecap="round" strokeWidth="10">
          {state === "finished" ? <path d="M91 99q6 -12 12 0m34 0q6 -12 12 0" fill="none" strokeWidth="5"/> :
            <path d="M98 90v12m44 -12v12"/>}
        </g>
        {state==="speaking" ? <ellipse className="voice-mouth" cx="120" cy="110" rx="8" ry={4+level*4} fill="#fff"/> :
          <path d="M113 107q7 9 14 0" stroke="#fff" strokeWidth="3.5" strokeLinecap="round" fill="none"/>}
        {["", "translate(240 0) scale(-1 1)"].map(transform => (
          <g key={transform} transform={transform}>
            <rect x="42" y="75" width="21" height="48" rx="10" fill="#32274c"/>
            <rect x="33" y="78" width="22" height="41" rx="10" fill={`url(#${id}band)`} stroke="#5133ac" strokeWidth="1.5"/>
            <path d="M39 91q0 -6 5 -7" stroke="#c8baff" strokeWidth="3" strokeLinecap="round" fill="none"/>
          </g>
        ))}
        <path d="M195 112q0 29 -40 27" stroke="#302842" strokeWidth="4" fill="none"/>
        <rect x="140" y="133" width="22" height="11" rx="5.5" fill="#302842"/>
        <path d="M21 40q2 13 14 15 -12 2 -14 15 -2 -13 -14 -15 12 -2 14 -15" fill="#b2e641" stroke="#8dbc28"/>
        <path d="M199 44l8 -13m1 22 15 -6m-13 17 10 2" stroke="#7952ed" strokeWidth="5" strokeLinecap="round"/>
      </motion.g>
    </svg>
  );
}
