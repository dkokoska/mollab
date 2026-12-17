import React, { useId } from "react";

interface Props {
  className?: string;
}

export const MolLabLogo: React.FC<Props> = ({ className = "w-8 h-8" }) => {
  const uid = useId().replace(/:/g, "");
  const bgId = `mollab-bg-${uid}`;
  const borderId = `mollab-border-${uid}`;
  const bondId = `mollab-bond-${uid}`;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <defs>
        <linearGradient id={bgId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#131c31" />
          <stop offset="100%" stopColor="#070c18" />
        </linearGradient>
        <linearGradient id={borderId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#22d3ee" stopOpacity="0.4" />
          <stop offset="100%" stopColor="#10b981" stopOpacity="0.35" />
        </linearGradient>
        <linearGradient id={bondId} x1="12%" y1="20%" x2="88%" y2="80%">
          <stop offset="0%" stopColor="#22d3ee" />
          <stop offset="100%" stopColor="#10b981" />
        </linearGradient>
      </defs>

      <rect
        x="2"
        y="2"
        width="60"
        height="60"
        rx="14"
        fill={`url(#${bgId})`}
        stroke={`url(#${borderId})`}
        strokeWidth="1.5"
      />

      {/* Subtle benzene ring backdrop */}
      <g stroke="#38bdf8" strokeOpacity="0.2" strokeWidth="1.5" strokeLinejoin="round">
        <polygon points="32,8.5 52.35,20.25 52.35,43.75 32,55.5 11.65,43.75 11.65,20.25" />
        <line x1="47.2" y1="23.2" x2="47.2" y2="40.8" strokeLinecap="round" />
        <line x1="32" y1="14.4" x2="16.8" y2="23.2" strokeLinecap="round" />
        <line x1="32" y1="49.6" x2="16.8" y2="40.8" strokeLinecap="round" />
      </g>

      {/* Bond-graph M */}
      <polyline
        points="16,44 20,20 32,37 44,20 48,44"
        stroke={`url(#${bondId})`}
        strokeWidth="4.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Five open circular atom nodes */}
      <g fill="#0b1120" stroke={`url(#${bondId})`} strokeWidth="3.6">
        <circle cx="16" cy="44" r="4.8" />
        <circle cx="20" cy="20" r="4.8" />
        <circle cx="32" cy="37" r="4.8" />
        <circle cx="44" cy="20" r="4.8" />
        <circle cx="48" cy="44" r="4.8" />
      </g>
    </svg>
  );
};
