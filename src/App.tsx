/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Trophy, Play, RotateCcw, Shield, Zap, Target, Hammer, Coins, ChevronRight, Pause, X } from 'lucide-react';

// Game Constants
const CANVAS_WIDTH = 800;
const CANVAS_HEIGHT = 500;
const PLAYER_SPEED = 5;
const POWERUP_SPAWN_RATE = 0.005;
const COIN_SPAWN_RATE = 0.01;
const BULLET_SPEED = 7;
const POWERUP_DURATION = 600; // ~10 seconds at 60fps

const AIRCRAFT_SKINS = [
  { id: 0, name: 'Interceptor', color: '#3b82f6', trail: '#60a5fa', description: 'Modelo padrão de alta manobrabilidade.' },
  { id: 1, name: 'Phoenix', color: '#ef4444', trail: '#f87171', description: 'Design agressivo para combate pesado.' },
  { id: 2, name: 'Ghost', color: '#a855f7', trail: '#c084fc', description: 'Protótipo stealth de tecnologia avançada.' },
  { id: 3, name: 'Vanguard', color: '#22c55e', trail: '#4ade80', description: 'Defensor robusto dos céus.' }
];

const DIFFICULTY_CONFIG = {
  easy: {
    label: 'Fácil',
    spawnRateMult: 0.7,
    speedMult: 0.8,
    healthMult: 0.7,
    bossHealthMult: 0.6,
    color: '#22c55e',
    description: 'Para iniciantes nos céus.'
  },
  medium: {
    label: 'Médio',
    spawnRateMult: 1.0,
    speedMult: 1.0,
    healthMult: 1.0,
    bossHealthMult: 1.0,
    color: '#3b82f6',
    description: 'O verdadeiro desafio Sky Ace.'
  },
  hard: {
    label: 'Difícil',
    spawnRateMult: 1.5,
    speedMult: 1.3,
    healthMult: 1.5,
    bossHealthMult: 1.8,
    color: '#ef4444',
    description: 'Apenas para pilotos experientes.'
  }
};

const UPGRADES_CONFIG = {
  damage: {
    name: 'Dano',
    levels: [10, 15, 25, 40, 60],
    costs: [0, 500, 1500, 3000, 6000]
  },
  fireRate: {
    name: 'Cadência',
    levels: [8, 7, 6, 5, 4], // Frame interval
    costs: [0, 800, 2000, 4000, 8000]
  },
  weaponType: {
    name: 'Armamento',
    levels: ['Standard', 'Dual', 'Triple'],
    costs: [0, 2500, 7500]
  },
  secondaryWeapon: {
    name: 'Arma Secundária',
    levels: ['Nenhuma', 'Mísseis', 'Canhão de Plasma', 'Canhão de Raios', 'Míssil Teleguiado', 'Canhão de Energia'],
    costs: [0, 3000, 7000, 25000, 45000, 85000]
  }
};

interface GameObject {
  id?: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

type PowerUpType = 'shield' | 'rapidFire' | 'repair' | 'slowmo';

interface PowerUp extends GameObject {
  type: PowerUpType;
  speed: number;
}

interface ActivePowerUp {
  type: PowerUpType;
  expiresAt: number;
}

interface Player extends GameObject {
  health: number;
  score: number;
  highScore: number;
  pitch: number;
  roll: number;
}

interface Enemy extends GameObject {
  speed: number;
  health: number;
  maxHealth: number;
  type: 'basic' | 'fast' | 'tank' | 'scout' | 'bomber';
  vx?: number;
  vy?: number;
  scoreValue?: number;
  yOffset?: number; // For zig-zagging
  hitTimer?: number;
  targetY?: number;
  evadeTimer?: number;
  shootTimer?: number;
  phase?: number;
  state?: 'approaching' | 'hunting' | 'evading' | 'retreating';
  formationId?: string;
  formationOffset?: { x: number, y: number };
}

interface Bullet extends GameObject {
  damage: number;
  vx: number;
  vy: number;
  color: string;
  size: number;
  angle: number;
}

const WEAPON_CONFIGS: any = {
  0: { // Standard
    name: 'Canhão Simples',
    getBullets: (x: number, y: number, damage: number) => [
      { x: x + 40, y: y + 10, width: 10, height: 4, vx: 18, vy: 0, damage, color: '#facc15', size: 4, angle: 0 }
    ],
    cooldown: 12
  },
  1: { // Dual
    name: 'Canhão Duplo',
    getBullets: (x: number, y: number, damage: number) => [
      { x: x + 40, y: y - 6, width: 12, height: 4, vx: 20, vy: 0, damage: damage * 0.8, color: '#fbbf24', size: 4, angle: 0 },
      { x: x + 40, y: y + 2, width: 12, height: 4, vx: 20, vy: 0, damage: damage * 0.8, color: '#fbbf24', size: 4, angle: 0 }
    ],
    cooldown: 10
  },
  2: { // Triple / Spread
    name: 'Disparo Espalhado',
    getBullets: (x: number, y: number, damage: number) => [
      { x: x + 45, y: y - 2, width: 12, height: 4, vx: 22, vy: 0, damage: damage * 0.7, color: '#f59e0b', size: 5, angle: 0 },
      { x: x + 40, y: y - 10, width: 10, height: 4, vx: 20, vy: -2, damage: damage * 0.5, color: '#f59e0b', size: 4, angle: -0.1 },
      { x: x + 40, y: y + 6, width: 10, height: 4, vx: 20, vy: 2, damage: damage * 0.5, color: '#f59e0b', size: 4, angle: 0.1 }
    ],
    cooldown: 14
  },
  3: { // Plasma Burst
    name: 'Rajada de Plasma',
    getBullets: (x: number, y: number, damage: number) => [
      { x: x + 45, y: y - 10, width: 14, height: 6, vx: 25, vy: -0.5, damage: damage * 1.2, color: '#60a5fa', size: 6, angle: -0.02 },
      { x: x + 45, y: y + 8, width: 14, height: 6, vx: 25, vy: 0.5, damage: damage * 1.2, color: '#60a5fa', size: 6, angle: 0.02 },
      { x: x + 55, y: y - 2, width: 18, height: 8, vx: 28, vy: 0, damage: damage * 1.5, color: '#3b82f6', size: 8, angle: 0 }
    ],
    cooldown: 8
  }
};

interface EnemyBullet extends GameObject {
  vx: number;
  vy: number;
  damage: number;
  color: string;
  size: number;
}

interface Boss extends GameObject {
  health: number;
  maxHealth: number;
  phase: number;
  active: boolean;
  attackTimer: number;
}

interface DamageText {
  x: number;
  y: number;
  text: string;
  life: number;
  color: string;
  vy: number;
}

function TutorialOverlay({ step, onNext, onSkip }: { step: number; onNext: () => void; onSkip: () => void }) {
  const steps = [
    {
      title: 'Movimentação',
      description: 'Mova o mouse para cima e para baixo para pilotar sua nave. Ela seguirá sua mira suavemente.',
      icon: <RotateCcw className="w-12 h-12 text-blue-400" />,
      highlight: 'none'
    },
    {
      title: 'Ataque Primário',
      description: 'Clique e segure o botão esquerdo do mouse para disparar suas armas principais.',
      icon: <Target className="w-12 h-12 text-red-500" />,
      highlight: 'none'
    },
    {
      title: 'Armas Secundárias',
      description: 'Pressione [ESPAÇO] ou o [BOTÃO DIREITO] para disparar mísseis, lasers ou plasma.',
      icon: <Zap className="w-12 h-12 text-orange-500" />,
      highlight: 'secondary'
    },
    {
      title: 'Sistema de Armas',
      description: 'Suas armas não consomem mais energia. Atire à vontade para destruir os inimigos antes que eles te alcancem!',
      icon: <Target className="w-12 h-12 text-blue-400" />,
      highlight: 'none'
    }
  ];

  const currentStep = steps[step];

  return (
    <motion.div 
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="absolute inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-[2px]"
    >
      <motion.div 
        key={step}
        initial={{ scale: 0.9, opacity: 0, y: 20 }}
        animate={{ scale: 1, opacity: 1, y: 0 }}
        className="bg-slate-800 border-2 border-slate-700 p-8 rounded-2xl shadow-2xl max-w-sm w-full mx-4 flex flex-col items-center text-center relative overflow-hidden"
      >
        <div className="absolute top-0 left-0 w-full h-1 bg-slate-700">
          <motion.div 
            className="h-full bg-blue-500 shadow-[0_0_10px_rgba(59,130,246,0.5)]"
            initial={{ width: `${(step / steps.length) * 100}%` }}
            animate={{ width: `${((step + 1) / steps.length) * 100}%` }}
          />
        </div>

        <div className="mb-6 p-4 bg-slate-900 rounded-full border border-slate-700 shadow-inner">
          {currentStep.icon}
        </div>

        <h2 className="text-2xl font-black uppercase italic tracking-tighter text-white mb-2">
          {currentStep.title}
        </h2>
        <p className="text-slate-400 text-sm leading-relaxed mb-8 px-2">
          {currentStep.description}
        </p>

        <div className="flex gap-4 w-full">
          <button 
            onClick={onSkip}
            className="flex-1 py-3 px-4 rounded-xl border border-slate-700 text-slate-500 font-bold text-[10px] uppercase tracking-widest hover:bg-slate-700/50 hover:text-white transition-all"
          >
            Pular
          </button>
          <button 
            onClick={onNext}
            className="flex-[2] py-3 px-4 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 text-white font-bold text-[10px] uppercase tracking-widest hover:from-blue-500 hover:to-indigo-500 transition-all shadow-lg flex items-center justify-center gap-2"
          >
            {step === steps.length - 1 ? 'Entendido!' : 'Próximo'}
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </motion.div>

      {/* Highlights */}
      {currentStep.highlight === 'energy' && (
        <motion.div 
          initial={{ opacity: 0, scale: 0.8 }}
          animate={{ opacity: 1, scale: 1 }}
          className="absolute top-20 left-4 w-72 h-36 border-4 border-dashed border-cyan-400 rounded-2xl pointer-events-none"
          style={{ zIndex: 60 }}
        >
          <div className="absolute inset-0 bg-cyan-400/10 rounded-xl" />
        </motion.div>
      )}
      
      {currentStep.highlight === 'secondary' && (
        <motion.div 
          initial={{ opacity: 0, scale: 0.8 }}
          animate={{ opacity: 1, scale: 1 }}
          className="absolute top-36 left-4 w-72 h-20 border-4 border-dashed border-orange-400 rounded-2xl pointer-events-none"
          style={{ zIndex: 60 }}
        >
          <div className="absolute inset-0 bg-orange-400/10 rounded-xl" />
        </motion.div>
      )}
    </motion.div>
  );
}

export default function App() {
  const [gameState, setGameState] = useState<'menu' | 'playing' | 'gameover' | 'hangar'>('menu');
  const [selectedSkin, setSelectedSkin] = useState(() => {
    const saved = localStorage.getItem('sky-ace-selected-skin');
    return saved ? parseInt(saved, 10) : 0;
  });
  const [score, setScore] = useState(0);
  const [highScore, setHighScore] = useState(() => {
    const saved = localStorage.getItem('sky-ace-high-score');
    return saved ? parseInt(saved, 10) : 0;
  });

  const [totalPoints, setTotalPoints] = useState(() => {
    const saved = localStorage.getItem('sky-ace-total-points');
    return saved ? parseInt(saved, 10) : 0;
  });

  const [upgrades, setUpgrades] = useState(() => {
    const saved = localStorage.getItem('sky-ace-upgrades');
    return saved ? JSON.parse(saved) : { damage: 0, fireRate: 0, weaponType: 0, secondaryWeapon: 0 };
  });

  const [difficulty, setDifficulty] = useState<keyof typeof DIFFICULTY_CONFIG>('medium');
  const [isPaused, setIsPaused] = useState(false);
  const [mousePos, setMousePos] = useState({ x: 0, y: 0 });
  const [showTutorial, setShowTutorial] = useState(false);
  const [tutorialStep, setTutorialStep] = useState(0);

  const startGame = () => {
    const tutorialCompleted = localStorage.getItem('sky-ace-tutorial-completed');
    if (!tutorialCompleted) {
      setShowTutorial(true);
      setTutorialStep(0);
    }
    setGameState('playing');
    setScore(0);
    setIsPaused(false);
  };

  const handleGameOver = (finalScore: number) => {
    setGameState('gameover');
    const newTotal = totalPoints + finalScore;
    setTotalPoints(newTotal);
    localStorage.setItem('sky-ace-total-points', newTotal.toString());

    if (finalScore > highScore) {
      setHighScore(finalScore);
      localStorage.setItem('sky-ace-high-score', finalScore.toString());
    }
  };

  const purchaseUpgrade = (type: 'damage' | 'fireRate' | 'weaponType' | 'secondaryWeapon') => {
    const currentLevel = upgrades[type];
    const nextCost = (UPGRADES_CONFIG as any)[type].costs[currentLevel + 1];
    
    if (nextCost !== undefined && totalPoints >= nextCost) {
      const newUpgrades = { ...upgrades, [type]: currentLevel + 1 };
      setUpgrades(newUpgrades);
      setTotalPoints(totalPoints - nextCost);
      localStorage.setItem('sky-ace-total-points', (totalPoints - nextCost).toString());
      localStorage.setItem('sky-ace-upgrades', JSON.stringify(newUpgrades));
    }
  };

  const currentScoreRef = useRef(0);

  return (
    <div className="min-h-screen bg-slate-900 flex items-center justify-center font-sans text-white overflow-hidden p-4">
      <div className="relative w-full max-w-[800px] aspect-[800/500] bg-slate-800 rounded-2xl shadow-2xl overflow-hidden border-4 border-slate-700">
        
        <AnimatePresence mode="wait">
          {gameState === 'menu' && (
            <motion.div
              key="menu"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9 }}
              className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-slate-900/80 backdrop-blur-sm"
            >
              <motion.h1 
                className="text-6xl md:text-7xl font-black mb-2 tracking-tighter text-blue-400 uppercase italic font-display"
                animate={{ scale: [1, 1.05, 1] }}
                transition={{ duration: 2, repeat: Infinity }}
              >
                Sky Ace
              </motion.h1>
              <p className="text-slate-400 mb-8 uppercase tracking-widest text-sm font-semibold">Defenda os Céus</p>

              <div className="flex flex-col items-center mb-8">
                <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest mb-3">Selecione a Dificuldade</span>
                <div className="flex gap-2 p-1 bg-slate-800 rounded-2xl border border-slate-700">
                  {(Object.entries(DIFFICULTY_CONFIG) as [keyof typeof DIFFICULTY_CONFIG, any][]).map(([key, config]) => (
                    <button
                      key={key}
                      onClick={() => setDifficulty(key)}
                      className={`px-4 py-2 rounded-xl text-xs font-black uppercase transition-all flex flex-col items-center gap-1 min-w-[80px] ${
                        difficulty === key 
                          ? 'bg-slate-700 text-white shadow-lg border border-slate-600' 
                          : 'text-slate-500 hover:text-slate-400'
                      }`}
                    >
                      <span style={{ color: difficulty === key ? config.color : 'inherit' }}>{config.label}</span>
                      <div 
                        className={`w-1 h-1 rounded-full transition-all ${difficulty === key ? 'scale-100' : 'scale-0'}`}
                        style={{ backgroundColor: config.color }}
                      />
                    </button>
                  ))}
                </div>
                <p className="text-[10px] text-slate-600 mt-2 italic font-medium">
                  {DIFFICULTY_CONFIG[difficulty].description}
                </p>
              </div>
              
              <div className="flex gap-4 mb-12">
                <div className="flex flex-col items-center p-4 bg-slate-800 rounded-xl border border-slate-700 w-32">
                  <Trophy className="text-yellow-500 mb-1" />
                  <span className="text-xs text-slate-500 uppercase font-bold">Recorde</span>
                  <span className="text-xl font-black">{highScore}</span>
                </div>
                <div className="flex flex-col items-center p-4 bg-slate-800 rounded-xl border border-slate-700 w-32">
                  <Coins className="text-blue-400 mb-1" />
                  <span className="text-xs text-slate-500 uppercase font-bold">Créditos</span>
                  <span className="text-xl font-black">{totalPoints}</span>
                </div>
              </div>

              <div className="flex gap-4">
                <motion.button
                  whileHover={{ scale: 1.1 }}
                  whileTap={{ scale: 0.95 }}
                  onClick={startGame}
                  className="group relative flex items-center gap-3 bg-blue-500 hover:bg-blue-400 text-white px-10 py-5 rounded-full font-black text-2xl shadow-[0_0_30px_rgba(59,130,246,0.5)] transition-all uppercase italic"
                >
                  <Play fill="currentColor" />
                  Decolar
                </motion.button>

                <motion.button
                  whileHover={{ scale: 1.1 }}
                  whileTap={{ scale: 0.95 }}
                  onClick={() => setGameState('hangar')}
                  className="flex items-center gap-3 bg-blue-600 hover:bg-blue-500 text-white px-8 py-5 rounded-full font-black text-xl shadow-xl transition-all uppercase"
                >
                  <Hammer className="w-6 h-6" />
                  Hangar
                </motion.button>
              </div>

              <div className="mt-12 flex gap-8 text-slate-500 text-xs uppercase font-bold">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-2 bg-slate-700 rounded-full flex items-center px-1">
                    <div className="w-2 h-2 bg-blue-400 rounded-full shadow-[0_0_8px_white]" />
                  </div>
                  <span>Mover Mouse</span>
                </div>
                <div className="flex items-center gap-2">
                  <div className="px-2 py-1 bg-slate-700 rounded border-b-2 border-slate-950">CLIQUE</div>
                  <span>Atirar</span>
                </div>
              </div>
            </motion.div>
          )}

          {gameState === 'hangar' && (
            <motion.div
              key="hangar"
              initial={{ opacity: 0, x: 100 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -100 }}
              onWheel={(e) => {
                // Ignore scroll if hovering over the scrollable upgrades list
                if ((e.target as HTMLElement).closest('.custom-scrollbar')) return;
                
                if (e.deltaY > 0) {
                  const next = (selectedSkin + 1) % AIRCRAFT_SKINS.length;
                  setSelectedSkin(next);
                  localStorage.setItem('sky-ace-selected-skin', next.toString());
                } else if (e.deltaY < 0) {
                  const next = (selectedSkin - 1 + AIRCRAFT_SKINS.length) % AIRCRAFT_SKINS.length;
                  setSelectedSkin(next);
                  localStorage.setItem('sky-ace-selected-skin', next.toString());
                }
              }}
              className="absolute inset-0 z-20 bg-slate-950 flex flex-col p-8"
            >
              <div className="flex justify-between items-center mb-6">
                <div>
                  <h2 className="text-4xl font-black italic uppercase font-display text-blue-400 leading-none">Hangar de Comando</h2>
                  <p className="text-slate-500 uppercase tracking-widest text-[10px] font-bold mt-1">Gire o scroll para alternar modelos</p>
                </div>
                <div className="bg-slate-900 px-6 py-3 rounded-xl border border-slate-800 flex items-center gap-3">
                  <Coins className="text-blue-400 w-5 h-5" />
                  <span className="text-2xl font-black tabular-nums">{totalPoints} Pts</span>
                </div>
              </div>

              <div className="flex-1 flex flex-col md:flex-row gap-6 min-h-0 overflow-hidden">
                {/* Visual Ship Preview (The "Rotating" Part) */}
                <div className="flex-1 bg-slate-900/50 rounded-3xl border border-slate-800/50 flex flex-col items-center justify-center relative overflow-hidden group">
                  {/* Holographic Pedestal */}
                  <div className="absolute bottom-12 w-48 h-12 bg-blue-500/5 rounded-[100%] blur-xl animate-pulse" />
                  <div className="absolute bottom-16 w-32 h-1 bg-blue-400/20 rounded-full blur-sm" />
                  
                  {/* Rotating Ship Display */}
                  <AnimatePresence mode="wait">
                    <motion.div
                      key={selectedSkin}
                      initial={{ scale: 0.5, opacity: 0, rotateY: -45 }}
                      animate={{ scale: 1, opacity: 1, rotateY: 0 }}
                      exit={{ scale: 1.5, opacity: 0, rotateY: 45 }}
                      transition={{ type: "spring", damping: 20, stiffness: 100 }}
                      className="relative flex items-center justify-center"
                      style={{ perspective: 1000 }}
                    >
                      <motion.div
                        animate={{ 
                          y: [0, -15, 0],
                          rotateY: [0, 15, -15, 0]
                        }}
                        transition={{ 
                          repeat: Infinity, 
                          duration: 6, 
                          ease: "easeInOut" 
                        }}
                        className="relative"
                      >
                        {/* Stylized 3D Ship Preview */}
                        <div 
                          className="w-48 h-12 rounded-full blur-2xl absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 opacity-40"
                          style={{ backgroundColor: AIRCRAFT_SKINS[selectedSkin].color }}
                        />
                        <svg width="240" height="120" viewBox="0 0 240 120" className="drop-shadow-[0_20px_50px_rgba(0,0,0,0.5)]">
                          <defs>
                            <linearGradient id="shipGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                              <stop offset="0%" stopColor={AIRCRAFT_SKINS[selectedSkin].color} stopOpacity="0.8" />
                              <stop offset="100%" stopColor="white" />
                            </linearGradient>
                          </defs>
                          <path d="M40,50 L200,60 L40,70 Z" fill="url(#shipGrad)" />
                          <path d="M80,30 L160,55 L80,110 L60,80 Z" fill={AIRCRAFT_SKINS[selectedSkin].color} opacity="0.6" />
                          <circle cx="140" cy="58" r="15" fill="rgba(255,255,255,0.2)" />
                        </svg>
                      </motion.div>
                    </motion.div>
                  </AnimatePresence>

                  <div className="absolute bottom-8 text-center bg-slate-950/80 backdrop-blur-md px-6 py-2 rounded-full border border-slate-800">
                    <span className="text-xl font-black italic uppercase text-white tracking-tighter">{AIRCRAFT_SKINS[selectedSkin].name}</span>
                    <p className="text-[10px] text-slate-500 uppercase font-bold tracking-widest">{AIRCRAFT_SKINS[selectedSkin].description}</p>
                  </div>
                </div>

                <div className="flex-[1.2] flex flex-col gap-6 overflow-hidden">
                  {/* Miniature Selection Row */}
                  <div className="flex gap-2 p-1 bg-slate-900 rounded-2xl border border-slate-800 shrink-0">
                    {AIRCRAFT_SKINS.map((skin, idx) => (
                      <motion.button
                        key={skin.id}
                        whileHover={{ scale: 1.02 }}
                        whileTap={{ scale: 0.98 }}
                        onClick={() => {
                          setSelectedSkin(idx);
                          localStorage.setItem('sky-ace-selected-skin', idx.toString());
                        }}
                        className={`flex-1 py-3 px-2 rounded-xl border transition-all text-[10px] font-black uppercase text-center relative overflow-hidden ${
                          selectedSkin === idx 
                            ? 'border-blue-500 bg-blue-500/10 text-white shadow-lg' 
                            : 'border-slate-800 bg-slate-800/30 text-slate-500 hover:text-slate-300'
                        }`}
                      >
                        {skin.name}
                        {selectedSkin === idx && (
                          <motion.div layoutId="activeSkin" className="absolute bottom-0 left-0 right-0 h-0.5 bg-blue-400" />
                        )}
                      </motion.button>
                    ))}
                  </div>

                  {/* Upgrades Scrollable Area */}
                  <div className="grid grid-cols-2 gap-3 flex-1 overflow-y-auto pr-2 custom-scrollbar content-start">
                    {(['damage', 'fireRate', 'weaponType', 'secondaryWeapon'] as const).map((type) => {
                      const level = upgrades[type as keyof typeof upgrades];
                      const config = (UPGRADES_CONFIG as any)[type];
                      const isMax = level >= config.levels.length - 1;
                      const nextCost = config.costs[level + 1];
                      const canAfford = totalPoints >= (nextCost || 0);

                      return (
                        <div key={type} className="bg-slate-900/80 p-4 rounded-2xl border border-slate-800 flex flex-col justify-between group hover:border-slate-600 transition-colors">
                          <div className="mb-4">
                            <div className="flex justify-between items-start mb-2">
                              <span className="text-slate-500 font-bold uppercase text-[9px] tracking-widest">{config.name}</span>
                              <span className="text-blue-400 font-black text-sm">Nv.{level + 1}</span>
                            </div>
                            <div className="text-sm font-black mb-1 italic uppercase line-clamp-1">
                              {config.levels[level]} 
                            </div>
                            <div className="flex gap-1">
                              {config.costs.map((_, i) => (
                                <div 
                                  key={i} 
                                  className={`h-1 flex-1 rounded-full ${i <= level ? 'bg-blue-400 shadow-[0_0_5px_#60a5fa]' : 'bg-slate-800'}`} 
                                />
                              ))}
                            </div>
                          </div>

                          <motion.button
                            whileTap={{ scale: 0.95 }}
                            disabled={isMax || !canAfford}
                            onClick={() => purchaseUpgrade(type)}
                            className={`w-full py-2 rounded-lg font-black uppercase text-[10px] flex items-center justify-center gap-1 transition-all ${
                              isMax 
                                ? 'bg-slate-800 text-slate-600 cursor-not-allowed'
                                : canAfford 
                                  ? 'bg-blue-600 hover:bg-blue-500 text-white'
                                  : 'bg-red-500/10 text-red-500 border border-red-500/20 cursor-not-allowed'
                            }`}
                          >
                            {isMax ? 'MAX' : (
                              <>
                                <Coins className="w-3 h-3" /> {nextCost}
                              </>
                            )}
                          </motion.button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="mt-6 flex gap-4 self-center">
                <button 
                  onClick={() => setGameState('menu')}
                  className="px-6 py-3 bg-slate-950 hover:bg-slate-900 text-slate-500 hover:text-white uppercase font-black text-[10px] tracking-widest transition-all rounded-xl border border-slate-800"
                >
                  Menu
                </button>
                <motion.button 
                  whileHover={{ scale: 1.05 }}
                  whileTap={{ scale: 0.95 }}
                  onClick={startGame}
                  className="px-12 py-3 bg-blue-500 hover:bg-blue-400 text-white uppercase font-black text-lg tracking-tighter transition-all rounded-xl shadow-[0_10px_30px_rgba(59,130,246,0.3)] italic flex items-center gap-2"
                >
                  <Play fill="currentColor" className="w-5 h-5" />
                  Decolar agora
                </motion.button>
              </div>
            </motion.div>
          )}

          {gameState === 'playing' && (
            <>
              <Game 
                key="game" 
                onGameOver={handleGameOver} 
                upgrades={upgrades}
                difficulty={difficulty}
                selectedSkin={selectedSkin}
                isPaused={isPaused || showTutorial}
                onTogglePause={() => setIsPaused(!isPaused)}
                onScoreUpdate={(s) => {
                  setScore(s);
                  currentScoreRef.current = s;
                }} 
              />
              {showTutorial && (
                <TutorialOverlay 
                  step={tutorialStep} 
                  onNext={() => {
                    if (tutorialStep < 3) {
                      setTutorialStep(tutorialStep + 1);
                    } else {
                      setShowTutorial(false);
                      localStorage.setItem('sky-ace-tutorial-completed', 'true');
                    }
                  }}
                  onSkip={() => {
                    setShowTutorial(false);
                    localStorage.setItem('sky-ace-tutorial-completed', 'true');
                  }}
                />
              )}
            </>
          )}

          {gameState === 'gameover' && (
            <motion.div
              key="gameover"
              initial={{ opacity: 0, scale: 0.8 }}
              animate={{ opacity: 1, scale: 1 }}
              className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-red-950/90 backdrop-blur-md text-white"
            >
              <h2 className="text-6xl font-black mb-2 uppercase italic text-red-500 font-display">Abatido!</h2>
              <p className="text-slate-400 mb-8 uppercase tracking-widest">Missão Encerrada</p>
              
              <div className="flex flex-col items-center gap-2 mb-10">
                <span className="text-slate-500 uppercase font-bold text-sm tracking-widest text-center">Ganhos em Créditos</span>
                <span className="text-8xl font-black tabular-nums tracking-tighter">{score}</span>
              </div>

              <div className="flex gap-4">
                <motion.button
                  whileHover={{ scale: 1.1 }}
                  whileTap={{ scale: 0.95 }}
                  onClick={startGame}
                  className="flex items-center gap-3 bg-white text-slate-900 px-10 py-4 rounded-full font-black text-xl shadow-xl hover:bg-slate-100 transition-all uppercase"
                >
                  <RotateCcw className="w-6 h-6" />
                  Denovo
                </motion.button>
                <motion.button
                  whileHover={{ scale: 1.1 }}
                  whileTap={{ scale: 0.95 }}
                  onClick={() => setGameState('hangar')}
                  className="flex items-center gap-3 bg-blue-500 text-white px-10 py-4 rounded-full font-black text-xl shadow-xl hover:bg-blue-400 transition-all uppercase"
                >
                  <Hammer className="w-6 h-6" />
                  Hangar
                </motion.button>
              </div>

              <button 
                onClick={() => setGameState('menu')}
                className="mt-8 text-slate-400 hover:text-white uppercase font-bold text-sm tracking-widest transition-colors"
              >
                Menu Principal
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Decorative Grid Background */}
        <div className="absolute inset-0 bg-[radial-gradient(#1e293b_1px,transparent_1px)] [background-size:40px_40px] opacity-20 pointer-events-none" />
      </div>
    </div>
  );
}

// Game Components

function Game({ 
  onGameOver, 
  onScoreUpdate,
  upgrades,
  difficulty = 'medium',
  selectedSkin = 0,
  isPaused = false,
  onTogglePause
}: { 
  onGameOver: (score: number) => void;
  onScoreUpdate: (score: number) => void;
  upgrades: { damage: number; fireRate: number; weaponType: number, secondaryWeapon: number };
  difficulty?: keyof typeof DIFFICULTY_CONFIG;
  selectedSkin?: number;
  isPaused?: boolean;
  onTogglePause?: () => void;
  key?: React.Key;
}) {
  const diffSettings = DIFFICULTY_CONFIG[difficulty];
  const skin = AIRCRAFT_SKINS[selectedSkin] || AIRCRAFT_SKINS[0];
  const [boss, setBoss] = useState<Boss | null>(null);
  const bossRef = useRef<Boss | null>(null);
  const [wave, setWave] = useState(1);
  const waveRef = useRef({
    current: 1,
    spawned: 0,
    total: 10,
    isTransitioning: false,
    timer: 0
  });
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const requestRef = useRef<number>(0);
  const [health, setHealth] = useState(100);
  const [currentScore, setCurrentScore] = useState(0);
  const [activeEffects, setActiveEffects] = useState<{ type: PowerUpType; remaining: number }[]>([]);
  
  // Stats calculation
  const stats = {
    damage: UPGRADES_CONFIG.damage.levels[upgrades.damage],
    fireRate: UPGRADES_CONFIG.fireRate.levels[upgrades.fireRate],
    weaponType: upgrades.weaponType, // 0: single, 1: dual, 2: triple
    secondaryWeapon: upgrades.secondaryWeapon // 0: none, 1: missiles, 2: plasma, 3: laser, 4: lightning, 5: homing
  };
  const playerRef = useRef<Player>({
    x: 100,
    y: CANVAS_HEIGHT / 2,
    width: 60,
    height: 30,
    health: 100,
    score: 0,
    highScore: 0,
    pitch: 0,
    roll: 0,
  });

  const mousePos = useRef({ x: 100, y: CANVAS_HEIGHT / 2 });
  const bulletsRef = useRef<Bullet[]>([]);
  const enemyBulletsRef = useRef<EnemyBullet[]>([]);
  const enemiesRef = useRef<Enemy[]>([]);
  const secondaryCooldownRef = useRef(0);
  const secondaryBulletsRef = useRef<{ 
    x: number, y: number, vx: number, vy: number, width: number, height: number, 
    damage: number, type: 'missile' | 'plasma' | 'laser' | 'lightning' | 'homing-missile' | 'energy-orb', life?: number, target?: Enemy | null, size?: number
  }[]>([]);
  const powerUpsRef = useRef<PowerUp[]>([]);
  const damageTextsRef = useRef<DamageText[]>([]);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const damageFlashRef = useRef(0);

  const playSound = (type: 'shoot' | 'explosion' | 'powerup' | 'hit' | 'secondary') => {
    try {
      if (!audioCtxRef.current) {
        audioCtxRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') ctx.resume();

      const now = ctx.currentTime;
      const gain = ctx.createGain();
      gain.connect(ctx.destination);

      if (type === 'shoot') {
        const osc = ctx.createOscillator();
        osc.type = 'square';
        osc.frequency.setValueAtTime(400, now);
        osc.frequency.exponentialRampToValueAtTime(100, now + 0.1);
        gain.gain.setValueAtTime(0.05, now);
        gain.gain.exponentialRampToValueAtTime(0.01, now + 0.1);
        osc.connect(gain);
        osc.start(now);
        osc.stop(now + 0.1);
      } else if (type === 'secondary') {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(200, now);
        osc.frequency.exponentialRampToValueAtTime(800, now + 0.3);
        gain.gain.setValueAtTime(0.1, now);
        gain.gain.exponentialRampToValueAtTime(0.01, now + 0.3);
        osc.connect(gain);
        osc.start(now);
        osc.stop(now + 0.3);
      } else if (type === 'explosion') {
        const bufferSize = ctx.sampleRate * 0.5;
        const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;
        
        const noise = ctx.createBufferSource();
        noise.buffer = buffer;
        const lowpass = ctx.createBiquadFilter();
        lowpass.type = 'lowpass';
        lowpass.frequency.setValueAtTime(1000, now);
        lowpass.frequency.exponentialRampToValueAtTime(100, now + 0.5);
        
        noise.connect(lowpass);
        lowpass.connect(gain);
        gain.gain.setValueAtTime(0.2, now);
        gain.gain.exponentialRampToValueAtTime(0.01, now + 0.5);
        noise.start(now);
        noise.stop(now + 0.5);

        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(100, now);
        osc.frequency.exponentialRampToValueAtTime(40, now + 0.5);
        osc.connect(gain);
        osc.start(now);
        osc.stop(now + 0.5);
      } else if (type === 'powerup') {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(440, now);
        osc.frequency.exponentialRampToValueAtTime(880, now + 0.2);
        gain.gain.setValueAtTime(0.15, now);
        gain.gain.exponentialRampToValueAtTime(0.01, now + 0.2);
        osc.connect(gain);
        osc.start(now);
        osc.stop(now + 0.2);
      } else if (type === 'hit') {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(150, now);
        osc.frequency.linearRampToValueAtTime(50, now + 0.1);
        gain.gain.setValueAtTime(0.1, now);
        gain.gain.exponentialRampToValueAtTime(0.01, now + 0.1);
        osc.connect(gain);
        osc.start(now);
        osc.stop(now + 0.1);
      }
    } catch (e) {
      console.warn('Audio failed');
    }
  };
  const effectTimersRef = useRef<{ [key in PowerUpType]?: number }>({});
  const particlesRef = useRef<{ 
    x: number, 
    y: number, 
    vx: number, 
    vy: number, 
    life: number, 
    maxLife: number,
    color: string, 
    size: number,
    type: 'spark' | 'smoke' | 'fire' | 'ring' | 'debris',
    angle?: number,
    spin?: number
  }[]>([]);
  const shakeRef = useRef(0);

  const createExplosion = (x: number, y: number, color: string, scale: number = 1) => {
    playSound('explosion');
    shakeRef.current = Math.min(30, shakeRef.current + 12 * scale);
    
    // Core flash
    particlesRef.current.push({
      x, y, vx: 0, vy: 0,
      life: 0.2, maxLife: 0.2,
      color: '#fff', size: 40 * scale,
      type: 'smoke'
    });

    // Spark particles (fast, glowing)
    for (let i = 0; i < 30 * scale; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = (Math.random() * 12 + 5) * scale;
      particlesRef.current.push({
        x, y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 0.6 + Math.random() * 0.4, 
        maxLife: 1,
        color: Math.random() > 0.5 ? '#fff' : color, 
        size: 1.5 + Math.random() * 2,
        type: 'spark'
      });
    }

    // Debris (rotating chunks)
    for (let i = 0; i < 8 * scale; i++) {
      particlesRef.current.push({
        x, y,
        vx: (Math.random() - 0.5) * 10 * scale,
        vy: (Math.random() - 0.5) * 10 * scale,
        life: 1.5 + Math.random() * 1, 
        maxLife: 2.5,
        color: '#1e293b', 
        size: 4 + Math.random() * 6,
        type: 'debris',
        angle: Math.random() * Math.PI * 2,
        spin: (Math.random() - 0.5) * 0.4
      });
    }

    // Smoke particles (expanding, drifting)
    for (let i = 0; i < 15 * scale; i++) {
      particlesRef.current.push({
        x, y,
        vx: (Math.random() - 0.5) * 4 * scale,
        vy: (Math.random() - 0.5) * 4 * scale - 1, // Slight upward drift
        life: 1.5 + Math.random() * 1.5, 
        maxLife: 3,
        color: 'rgba(100, 116, 139, 0.4)', 
        size: 20 + Math.random() * 30 * scale,
        type: 'smoke'
      });
    }

    // Shockwave rings
    for (let i = 0; i < 2; i++) {
      particlesRef.current.push({
        x, y, vx: 0, vy: 0,
        life: 0.5 + i * 0.3, maxLife: 0.5 + i * 0.3,
        color, size: 5,
        type: 'ring'
      });
    }
  };

  const createHitEffect = (x: number, y: number, color: string) => {
    playSound('hit');
    shakeRef.current = Math.min(10, shakeRef.current + 2);
    for (let i = 0; i < 8; i++) {
      particlesRef.current.push({
        x, y,
        vx: (Math.random() - 0.5) * 10,
        vy: (Math.random() - 0.5) * 10,
        life: 0.5, maxLife: 0.5,
        color: Math.random() > 0.4 ? color : '#fff', 
        size: 1 + Math.random() * 2,
        type: 'spark'
      });
    }
    particlesRef.current.push({
      x, y, vx: 0, vy: 0,
      life: 0.2, maxLife: 0.2,
      color: '#fff', size: 2,
      type: 'ring'
    });
  };

  const createDamageIndicator = (x: number, y: number, amount: number, isCritical = false) => {
    damageTextsRef.current.push({
      x: x + (Math.random() - 0.5) * 20,
      y: y + (Math.random() - 0.5) * 20,
      text: Math.round(amount).toString(),
      life: 1.0,
      color: isCritical ? '#facc15' : '#fff',
      vy: -1 - Math.random()
    });
  };

  const createMuzzleFlash = (x: number, y: number) => {
    for (let i = 0; i < 8; i++) {
      particlesRef.current.push({
        x, y,
        vx: 4 + Math.random() * 6,
        vy: (Math.random() - 0.5) * 4,
        life: 0.2, maxLife: 0.2,
        color: Math.random() > 0.5 ? '#fff' : '#fbbf24', 
        size: 2 + Math.random() * 4,
        type: 'fire'
      });
    }
  };

  const cloudsRef = useRef<{ x: number, y: number, speed: number, size: number }[]>([]);
  const isShooting = useRef(false);
  const isSecondaryTriggered = useRef(false);
  const frameCount = useRef(0);
  const [secondaryCooldownPercent, setSecondaryCooldownPercent] = useState(0);
  const [isFiringState, setIsFiringState] = useState(false);
  const [reticlePos, setReticlePos] = useState({ x: 0, y: 0 });

  useEffect(() => {
    // Initialize clouds
    if (cloudsRef.current.length === 0) {
      for (let i = 0; i < 5; i++) {
        cloudsRef.current.push({
          x: Math.random() * CANVAS_WIDTH,
          y: Math.random() * CANVAS_HEIGHT,
          speed: 0.5 + Math.random() * 1,
          size: 50 + Math.random() * 100,
        });
      }
    }

    const handleMouseMove = (e: MouseEvent | TouchEvent) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const clientX = 'touches' in e ? (e as TouchEvent).touches[0].clientX : (e as MouseEvent).clientX;
      const clientY = 'touches' in e ? (e as TouchEvent).touches[0].clientY : (e as MouseEvent).clientY;
      
      mousePos.current = {
        x: (clientX - rect.left) * (CANVAS_WIDTH / rect.width),
        y: (clientY - rect.top) * (CANVAS_HEIGHT / rect.height),
      };
      setReticlePos(mousePos.current);
    };

    const handleMouseDown = (e: MouseEvent) => { 
      if (e.button === 0) {
        isShooting.current = true;
        setIsFiringState(true);
      }
      if (e.button === 2) isSecondaryTriggered.current = true;
    };
    const handleMouseUp = (e: MouseEvent) => { 
      if (e.button === 0) {
        isShooting.current = false;
        setIsFiringState(false);
      }
      if (e.button === 2) isSecondaryTriggered.current = false;
    };
    const handleContextMenu = (e: Event) => e.preventDefault();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        e.preventDefault();
        isSecondaryTriggered.current = true;
      }
      if (e.code === 'KeyP' || e.code === 'Escape') {
        onTogglePause?.();
      }
    };
    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') isSecondaryTriggered.current = false;
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mousedown', handleMouseDown as any);
    window.addEventListener('mouseup', handleMouseUp as any);
    window.addEventListener('contextmenu', handleContextMenu);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('touchstart', handleMouseMove);
    window.addEventListener('touchend', () => { 
      isShooting.current = false; 
      setIsFiringState(false);
    });

    const starLayers = [
      { count: 100, speed: 0.1, size: 1, opacity: 0.3 },
      { count: 50, speed: 0.3, size: 2, opacity: 0.5 },
      { count: 20, speed: 1.2, size: 3, opacity: 0.8 }
    ].map(layer => ({
      ...layer,
      stars: Array.from({ length: layer.count }, () => ({
        x: Math.random() * CANVAS_WIDTH,
        y: Math.random() * CANVAS_HEIGHT
      }))
    }));

    const spawnEnemy = (type: Enemy['type'], x: number, y: number, formationId?: string, offset?: {x: number, y: number}) => {
    const baseHealth = type === 'tank' ? 150 : type === 'bomber' ? 80 : 40;
    const waveMult = 1 + (waveRef.current.current - 1) * 0.15;
    const health = baseHealth * diffSettings.healthMult * waveMult;
    
    enemiesRef.current.push({
      id: `e-${frameCount.current}-${Math.random()}`,
      x,
      y,
      width: type === 'tank' ? 60 : 40,
      height: type === 'tank' ? 40 : 30,
      vx: 0,
      vy: 0,
      health,
      maxHealth: health,
      speed: (type === 'fast' ? 5 : type === 'tank' ? 1.5 : 2.5) * diffSettings.speedMult * (1 + (waveRef.current.current - 1) * 0.05),
      scoreValue: (type === 'tank' ? 500 : 100) * waveRef.current.current,
      type: type,
      yOffset: Math.random() * Math.PI * 2,
      hitTimer: 0,
      state: 'approaching',
      formationId,
      formationOffset: offset
    });
  };

  const createEnemyBullet = (ex: number, ey: number, vx: number, vy: number, damage: number, color: string, size: number) => {
    enemyBulletsRef.current.push({
      x: ex,
      y: ey,
      width: size,
      height: size,
      vx,
      vy,
      damage,
      color,
      size
    });
  };

    const draw = () => {
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (!ctx || !canvas) return;

      const isSlowmo = (effectTimersRef.current.slowmo || 0) > frameCount.current;
      const isShielding = (effectTimersRef.current.shield || 0) > frameCount.current;
      const isRapid = (effectTimersRef.current.rapidFire || 0) > frameCount.current;

      // --- BACKGROUND ---
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

      // Parallax Stars
      starLayers.forEach((layer, layerIdx) => {
        ctx.fillStyle = `rgba(255, 255, 255, ${layer.opacity})`;
        layer.stars.forEach(star => {
          star.x -= layer.speed * (isSlowmo ? 0.3 : 1);
          if (star.x < 0) star.x = CANVAS_WIDTH;
          
          ctx.beginPath();
          ctx.arc(star.x, star.y, layer.size, 0, Math.PI * 2);
          ctx.fill();
          
          if (layerIdx === 2) { // Add glow to brightest stars
            ctx.shadowBlur = 10;
            ctx.shadowColor = '#fff';
            ctx.fill();
            ctx.shadowBlur = 0;
          }
        });
      });

      // Fog/Nebula Effect
      const nebulaGrad = ctx.createRadialGradient(
        CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2, 0,
        CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2, CANVAS_WIDTH
      );
      nebulaGrad.addColorStop(0, 'rgba(30, 27, 75, 0.2)');
      nebulaGrad.addColorStop(1, 'rgba(15, 23, 42, 0)');
      ctx.fillStyle = nebulaGrad;
      ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

      // --- SCREEN SHAKE ---
      ctx.save();
      if (shakeRef.current > 0) {
        const dx = (Math.random() - 0.5) * shakeRef.current;
        const dy = (Math.random() - 0.5) * shakeRef.current;
        ctx.translate(dx, dy);
      }

      // --- ENTITIES ---

      // Bullets
      bulletsRef.current.forEach(b => {
        ctx.save();
        ctx.shadowBlur = 15;
        ctx.shadowColor = b.color;
        
        const grad = ctx.createLinearGradient(b.x, b.y, b.x + b.width, b.y);
        grad.addColorStop(0, 'white');
        grad.addColorStop(1, b.color);
        
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.roundRect(b.x, b.y, b.width, b.height, 2);
        ctx.fill();
        ctx.restore();
      });

      // Secondary Bullets
      secondaryBulletsRef.current.forEach(sb => {
        ctx.save();
        if (sb.type === 'missile') {
          ctx.translate(sb.x, sb.y);
          ctx.rotate(Math.atan2(sb.vy, sb.vx));
          ctx.fillStyle = '#1e293b';
          ctx.fillRect(-sb.width/2, -sb.height/2, sb.width, sb.height);
          ctx.fillStyle = '#ef4444';
          ctx.fillRect(sb.width/2 - 4, -sb.height/2, 4, sb.height);
          // Missile Glow
          ctx.shadowBlur = 10;
          ctx.shadowColor = '#f97316';
          ctx.fillStyle = '#f97316';
          ctx.fillRect(-sb.width/2 - 5, -2, 5, 4);
        } else if (sb.type === 'plasma') {
          ctx.shadowBlur = 20;
          ctx.shadowColor = '#c026d3';
          const pGrad = ctx.createRadialGradient(sb.x + sb.width/2, sb.y + sb.height/2, 0, sb.x + sb.width/2, sb.y + sb.height/2, sb.width/2);
          pGrad.addColorStop(0, '#f0abfc');
          pGrad.addColorStop(1, '#c026d3');
          ctx.fillStyle = pGrad;
          ctx.beginPath();
          ctx.arc(sb.x + sb.width/2, sb.y + sb.height/2, sb.width/2, 0, Math.PI * 2);
          ctx.fill();
        } else if (sb.type === 'energy-orb') {
          // Energy Orb Visuals
          const time = frameCount.current;
          const pulse = Math.sin(time * 0.1) * 5;
          const radius = (sb.size || 30) / 2 + pulse;
          
          ctx.shadowBlur = 40;
          ctx.shadowColor = '#eab308';
          
          const eGrad = ctx.createRadialGradient(sb.x, sb.y, 0, sb.x, sb.y, radius);
          eGrad.addColorStop(0, '#fff');
          eGrad.addColorStop(0.3, '#fef08a');
          eGrad.addColorStop(1, '#eab308');
          
          ctx.fillStyle = eGrad;
          ctx.beginPath();
          ctx.arc(sb.x, sb.y, radius, 0, Math.PI * 2);
          ctx.fill();
          
          // Outer plasma ring
          ctx.strokeStyle = 'rgba(254, 240, 138, 0.5)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(sb.x, sb.y, radius + 5 + Math.sin(time * 0.2) * 3, 0, Math.PI * 2);
          ctx.stroke();
        } else if (sb.type === 'lightning') {
          ctx.shadowBlur = 20;
          ctx.shadowColor = '#60a5fa';
          ctx.strokeStyle = '#fff';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(sb.x - 20, sb.y);
          for (let i = 0; i < 5; i++) {
            ctx.lineTo(sb.x - 20 + i * 20, sb.y + (Math.random() - 0.5) * 15);
          }
          ctx.stroke();
          
          ctx.fillStyle = '#60a5fa';
          ctx.beginPath();
          ctx.arc(sb.x, sb.y, 8, 0, Math.PI * 2);
          ctx.fill();
        } else if (sb.type === 'homing-missile') {
          ctx.translate(sb.x, sb.y);
          ctx.rotate(Math.atan2(sb.vy, sb.vx));
          ctx.fillStyle = '#064e3b';
          ctx.beginPath();
          ctx.roundRect(-sb.width/2, -sb.height/2, sb.width, sb.height, 2);
          ctx.fill();
          
          ctx.fillStyle = '#34d399';
          ctx.fillRect(sb.width/2 - 4, -sb.height/2, 4, sb.height);
          
          ctx.shadowBlur = 15;
          ctx.shadowColor = '#34d399';
          ctx.fillStyle = '#34d399';
          ctx.beginPath();
          ctx.arc(-sb.width/2, 0, 4, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      });

      // Enemy Bullets
      enemyBulletsRef.current.forEach(eb => {
        ctx.save();
        ctx.shadowBlur = 10;
        ctx.shadowColor = eb.color;
        ctx.fillStyle = eb.color;
        ctx.beginPath();
        ctx.arc(eb.x + eb.width / 2, eb.y + eb.height / 2, eb.width / 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(eb.x + eb.width / 2, eb.y + eb.height / 2, eb.width / 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      });

      // Enemies
      enemiesRef.current.forEach(e => {
        const colors = {
          basic: '#ef4444',
          fast: '#ea580c',
          tank: '#7f1d1d',
          scout: '#84cc16',
          bomber: '#7c2d12'
        };
        ctx.save();
        ctx.translate(e.x + e.width / 2, e.y + e.height / 2);
        
        ctx.shadowBlur = 10;
        ctx.shadowColor = colors[e.type];
        
        ctx.fillStyle = (e.hitTimer && e.hitTimer > 0) ? '#fff' : colors[e.type];
        
        // Ship designs
        if (e.type === 'tank') {
          ctx.beginPath();
          ctx.roundRect(-e.width/2, -e.height/2, e.width, e.height, 8);
          ctx.fill();
          ctx.fillStyle = 'rgba(0,0,0,0.3)';
          ctx.fillRect(-e.width/4, -e.height/4, e.width/2, e.height/2);
        } else if (e.type === 'scout') {
          ctx.beginPath();
          ctx.moveTo(-e.width/2, 0);
          ctx.lineTo(e.width/2, -e.height/2);
          ctx.lineTo(e.width/2, e.height/2);
          ctx.closePath();
          ctx.fill();
        } else {
          ctx.beginPath();
          ctx.ellipse(0, 0, e.width/2, e.height/2, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = 'rgba(0,0,0,0.3)';
          ctx.fillRect(0, -e.height/8, e.width/3, e.height/4);
        }
        ctx.restore();

        // Health bar
        if (e.health < e.maxHealth) {
          ctx.fillStyle = 'rgba(0,0,0,0.5)';
          ctx.fillRect(e.x, e.y - 12, e.width, 4);
          ctx.fillStyle = '#ef4444';
          ctx.fillRect(e.x, e.y - 12, e.width * (e.health / e.maxHealth), 4);
        }
      });

      // PowerUps
      powerUpsRef.current.forEach(p => {
        const floatY = Math.sin(frameCount.current * 0.1) * 5;
        const color = p.type === 'shield' ? '#3b82f6' : p.type === 'rapidFire' ? '#f59e0b' : p.type === 'slowmo' ? '#a855f7' : '#22c55e';
        ctx.save();
        ctx.shadowBlur = 20;
        ctx.shadowColor = color;
        ctx.fillStyle = color;
        ctx.translate(p.x, p.y + floatY);
        ctx.beginPath();
        ctx.roundRect(0, 0, p.width, p.height, 8);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 16px Inter';
        ctx.textAlign = 'center';
        ctx.fillText(p.type[0].toUpperCase(), p.width/2, p.height/2 + 6);
        ctx.restore();
      });

      // Boss
      if (bossRef.current) {
        const b = bossRef.current;
        const variation = Math.floor(waveRef.current.current / 10) % 3;
        ctx.save();
        ctx.translate(b.x + b.width / 2, b.y + b.height / 2);
        
        ctx.shadowBlur = 40;
        const bossColor = variation === 0 ? '#ef4444' : variation === 1 ? '#a855f7' : '#3b82f6';
        ctx.shadowColor = b.phase === 3 ? '#fff' : bossColor;
        
        if (variation === 0) {
          // Massive Core - Type A
          ctx.rotate(frameCount.current * 0.01);
          ctx.fillStyle = '#450a0a';
          ctx.beginPath();
          ctx.rect(-b.width/4, -b.height/4, b.width/2, b.height/2);
          ctx.fill();
          
          // Spinning Rings
          ctx.rotate(frameCount.current * -0.02);
          ctx.strokeStyle = bossColor;
          ctx.lineWidth = 10;
          ctx.beginPath();
          ctx.arc(0, 0, b.width/2, 0, Math.PI * 2);
          ctx.stroke();
        } else if (variation === 1) {
          // Void Star - Type B
          ctx.rotate(frameCount.current * 0.02);
          ctx.fillStyle = '#1e1b4b';
          ctx.beginPath();
          for (let i = 0; i < 8; i++) {
            const r = i % 2 === 0 ? b.width/2 : b.width/4;
            const angle = (i/8) * Math.PI * 2;
            ctx.lineTo(Math.cos(angle) * r, Math.sin(angle) * r);
          }
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = bossColor;
          ctx.lineWidth = 5;
          ctx.stroke();
        } else {
          // Tech Hex - Type C
          ctx.rotate(frameCount.current * -0.01);
          ctx.fillStyle = '#0f172a';
          ctx.beginPath();
          for (let i = 0; i < 6; i++) {
            const angle = (i/6) * Math.PI * 2;
            ctx.lineTo(Math.cos(angle) * b.width/2.5, Math.sin(angle) * b.width/2.5);
          }
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = bossColor;
          ctx.lineWidth = 15;
          ctx.stroke();
        }
        
        ctx.restore();

        // Boss Health
        ctx.fillStyle = 'rgba(0,0,0,0.8)';
        ctx.fillRect(b.x, b.y - 30, b.width, 10);
        ctx.fillStyle = '#ef4444';
        ctx.fillRect(b.x, b.y - 30, b.width * (b.health / b.maxHealth), 10);
      }

      // Player
      const p = playerRef.current;
      ctx.save();
      ctx.translate(p.x + p.width / 2, p.y + p.height / 2);
      
      // Apply Advanced Flight Rotations
      ctx.rotate(p.pitch);
      ctx.scale(1, Math.cos(p.roll)); // Simulate roll depth
      
      // Additional roll skew/tilt for extra realism
      ctx.transform(1, p.roll * 0.2, 0, 1, 0, 0);

      // Engine Glow
      const glowGrad = ctx.createRadialGradient(-p.width/2, 0, 0, -p.width/2, 0, 30);
      const trailColor = isRapid ? '#ef4444' : skin.trail;
      glowGrad.addColorStop(0, `${trailColor}cc`);
      glowGrad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = glowGrad;
      ctx.beginPath();
      ctx.arc(-p.width/2, 0, 30, 0, Math.PI * 2);
      ctx.fill();

      // Shield
      if (isShielding) {
        ctx.shadowBlur = 20;
        ctx.shadowColor = '#60a5fa';
        ctx.strokeStyle = 'rgba(96, 165, 250, 0.5)';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(0, 0, 40, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Main Ship Body
      const shipGrad = ctx.createLinearGradient(-p.width / 2, 0, p.width / 2, 0);
      shipGrad.addColorStop(0, `${skin.color}cc`);
      shipGrad.addColorStop(0.5, skin.color);
      shipGrad.addColorStop(1, '#fff');
      
      ctx.fillStyle = shipGrad;
      
      // Fusilagem (Pointed Nose)
      ctx.beginPath();
      ctx.moveTo(-p.width / 2, -p.height / 4);
      ctx.lineTo(p.width / 2, 0);
      ctx.lineTo(-p.width / 2, p.height / 4);
      ctx.closePath();
      ctx.fill();

      // Wing Detail
      ctx.fillStyle = '#1d4ed8';
      ctx.beginPath();
      ctx.moveTo(-p.width / 4, -p.height / 2);
      ctx.lineTo(p.width / 4, -p.height / 4);
      ctx.lineTo(-p.width / 4, -p.height / 8);
      ctx.closePath();
      ctx.fill();
      
      ctx.beginPath();
      ctx.moveTo(-p.width / 4, p.height / 2);
      ctx.lineTo(p.width / 4, p.height / 4);
      ctx.lineTo(-p.width / 4, p.height / 8);
      ctx.closePath();
      ctx.fill();

      // Cockpit Window
      ctx.fillStyle = 'rgba(147, 197, 253, 0.6)';
      ctx.beginPath();
      ctx.ellipse(p.width / 6, 0, p.width / 6, p.height / 6, 0, 0, Math.PI * 2);
      ctx.fill();
      
      // Metal highlights
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.restore();

      // --- PARTICLES ---
      particlesRef.current.forEach(part => {
        ctx.save();
        ctx.globalAlpha = part.life / part.maxLife;
        ctx.fillStyle = part.color;
        if (part.type === 'ring') {
          ctx.strokeStyle = part.color;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(part.x, part.y, (1 - part.life/part.maxLife) * 100, 0, Math.PI * 2);
          ctx.stroke();
        } else if (part.type === 'debris') {
          ctx.translate(part.x, part.y);
          ctx.rotate(part.angle || 0);
          ctx.fillRect(-part.size/2, -part.size/2, part.size, part.size);
        } else {
          ctx.beginPath();
          ctx.arc(part.x, part.y, part.size, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      });

      // --- UI OVERLAYS ---

      // Damage Text
      damageTextsRef.current.forEach(dt => {
        ctx.save();
        ctx.globalAlpha = dt.life;
        ctx.fillStyle = dt.color;
        ctx.font = `bold ${14 * dt.life + 10}px Inter`;
        ctx.textAlign = 'center';
        ctx.fillText(dt.text, dt.x, dt.y);
        ctx.restore();
      });

      // Slowmo Filter
      if (isSlowmo) {
        ctx.fillStyle = 'rgba(168, 85, 247, 0.1)';
        ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
      }

      ctx.restore(); // End screen shake

      // Damage Flash Overlay
      if (damageFlashRef.current > 0) {
        const flashIntensity = damageFlashRef.current;
        ctx.fillStyle = `rgba(239, 68, 68, ${flashIntensity * 0.4})`;
        ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
        
        // Inner vignette
        const grad = ctx.createRadialGradient(CANVAS_WIDTH/2, CANVAS_HEIGHT/2, 0, CANVAS_WIDTH/2, CANVAS_HEIGHT/2, CANVAS_WIDTH/1.2);
        grad.addColorStop(0, 'rgba(239, 68, 68, 0)');
        grad.addColorStop(1, `rgba(239, 68, 68, ${flashIntensity * 0.6})`);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
      }

      // Scanlines effect
      ctx.fillStyle = 'rgba(0, 0, 0, 0.05)';
      for (let i = 0; i < CANVAS_HEIGHT; i += 4) {
        ctx.fillRect(0, i, CANVAS_WIDTH, 1);
      }
    };

    const update = () => {
      if (isPaused) {
        requestRef.current = requestAnimationFrame(update);
        return;
      }
      const isSlowmo = (effectTimersRef.current.slowmo || 0) > frameCount.current;
      const isRapid = (effectTimersRef.current.rapidFire || 0) > frameCount.current;
      const isShielding = (effectTimersRef.current.shield || 0) > frameCount.current;
      const timeScale = isSlowmo ? 0.35 : 1;
      
      const player = playerRef.current;
      frameCount.current++;

      // --- Advanced Flight Controls ---
      const dy = (mousePos.current.y - player.y - player.height / 2);
      const dx = (mousePos.current.x - player.x - player.width / 2);

      // Smooth movement with inertia
      player.y += dy * 0.15 * timeScale;
      player.x += dx * 0.1 * timeScale;
      
      // Boundaries
      if (player.x < 50) player.x = 50;
      if (player.x > CANVAS_WIDTH / 2) player.x = CANVAS_WIDTH / 2;
      if (player.y < 20) player.y = 20;
      if (player.y > CANVAS_HEIGHT - player.height - 20) player.y = CANVAS_HEIGHT - player.height - 20;

      // Orientation Physics (Advanced Control Feel)
      const targetPitch = Math.max(-0.3, Math.min(0.3, dy * 0.02 * timeScale));
      player.pitch += (targetPitch - player.pitch) * 0.1;
      
      const targetRoll = Math.max(-0.7, Math.min(0.7, dx * 0.05 * timeScale));
      player.roll += (targetRoll - player.roll) * 0.1;

      // Return to level flight if no movement
      if (Math.abs(dy) < 1) player.pitch *= 0.9;
      if (Math.abs(dx) < 1) player.roll *= 0.9;

      // --- Engine Trail Particles ---
      if (frameCount.current % 2 === 0) {
        const trailColor = isRapid ? '#ef4444' : skin.trail;
        // Primary Engine Trail
        particlesRef.current.push({
          x: player.x,
          y: player.y + player.height / 2,
          vx: -5 - Math.random() * 5,
          vy: (Math.random() - 0.5) * 2 + (player.pitch * 5),
          life: 0.6, maxLife: 0.6,
          color: trailColor,
          size: 2 + Math.random() * 4,
          type: 'fire'
        });
        
        // Wingtip vortices when banking heavily
        if (Math.abs(player.roll) > 0.3) {
          [ -1, 1 ].forEach(side => {
            particlesRef.current.push({
              x: player.x,
              y: player.y + player.height / 2 + (side * player.height * 0.8),
              vx: -8,
              vy: 0,
              life: 0.4, maxLife: 0.4,
              color: 'rgba(255,255,255,0.4)',
              size: 1,
              type: 'smoke'
            });
          });
        }

        // Low health effects: Smoke and Sparks
        if (player.health < 40) {
          if (Math.random() < 0.4) {
            particlesRef.current.push({
              x: player.x + Math.random() * player.width,
              y: player.y + Math.random() * player.height,
              vx: -2 - Math.random() * 2,
              vy: -1 - Math.random() * 2,
              life: 1.0, maxLife: 1.0,
              color: 'rgba(50,50,50,0.8)',
              size: 5 + Math.random() * 10,
              type: 'smoke'
            });
          }
          if (player.health < 20 && Math.random() < 0.2) {
            particlesRef.current.push({
              x: player.x + Math.random() * player.width,
              y: player.y + Math.random() * player.height,
              vx: (Math.random() - 0.5) * 10,
              vy: (Math.random() - 0.5) * 10,
              life: 0.3, maxLife: 0.3,
              color: '#fde047',
              size: 2,
              type: 'fire'
            });
          }
        }
      }

      // Secondary Weapon Firing
      if (stats.secondaryWeapon > 0) {
        if (secondaryCooldownRef.current > 0) secondaryCooldownRef.current--;
        
        if (isSecondaryTriggered.current && secondaryCooldownRef.current <= 0) {
          const centerX = player.x + player.width / 2;
          const centerY = player.y + player.height / 2;
          const noseX = centerX + (player.width / 2) * Math.cos(player.pitch);
          const noseY = centerY + (player.width / 2) * Math.sin(player.pitch);

          playSound('secondary');
          if (stats.secondaryWeapon === 1) { // Mísseis
            secondaryCooldownRef.current = 120; // 2 seconds
            [1, -1].forEach(dir => {
              secondaryBulletsRef.current.push({
                x: noseX, y: noseY,
                vx: -2, vy: dir * 5 + player.pitch * 3,
                width: 12, height: 6,
                damage: stats.damage * 3,
                type: 'missile'
              });
            });
          } else if (stats.secondaryWeapon === 2) { // Canhão de Plasma
            secondaryCooldownRef.current = 180;
            secondaryBulletsRef.current.push({
              x: noseX, y: noseY - 10,
              vx: 4, vy: player.pitch * 2,
              width: 40, height: 20,
              damage: stats.damage * 0.5,
              type: 'plasma'
            });
          } else if (stats.secondaryWeapon === 3) { // Canhão de Raios
            secondaryCooldownRef.current = 300;
            secondaryBulletsRef.current.push({
              x: noseX, y: noseY,
              vx: 15, vy: 0,
              width: 100, height: 2,
              damage: stats.damage * 8,
              type: 'lightning'
            });
            shakeRef.current = 10;
          } else if (stats.secondaryWeapon === 4) { // Míssil Teleguiado
            secondaryCooldownRef.current = 200;
            for (let i = 0; i < 4; i++) {
              secondaryBulletsRef.current.push({
                x: noseX, y: noseY + (i - 1.5) * 15,
                vx: 2, vy: (i - 1.5) * 2,
                width: 14, height: 8,
                damage: stats.damage * 3.5,
                type: 'homing-missile'
              });
            }
          } else if (stats.secondaryWeapon === 5) { // Canhão de Energia
            secondaryCooldownRef.current = 400;
            secondaryBulletsRef.current.push({
              x: noseX, y: noseY - 20,
              vx: 5, vy: player.pitch * 3,
              width: 40, height: 40,
              damage: stats.damage * 15,
              type: 'energy-orb',
              size: 40
            });
            shakeRef.current = 30;
          }
        }
      }

      // Damage flash decay
      if (damageFlashRef.current > 0) {
        damageFlashRef.current -= 0.05 * timeScale;
        if (damageFlashRef.current < 0) damageFlashRef.current = 0;
      }

      // Shooting
      const weaponLevel = Math.min(stats.weaponType, 3);
      const weaponConfig = WEAPON_CONFIGS[weaponLevel];
      const fireRate = Math.max(1, isRapid ? Math.ceil(weaponConfig.cooldown / 2) : weaponConfig.cooldown);

      if (isShooting.current && frameCount.current % fireRate === 0) {
        playSound('shoot');
        
        const centerX = player.x + player.width / 2;
        const centerY = player.y + player.height / 2;
        const noseX = centerX + (player.width / 2) * Math.cos(player.pitch);
        const noseY = centerY + (player.width / 2) * Math.sin(player.pitch);

        createMuzzleFlash(noseX, noseY);
        
        const configBullets = weaponConfig.getBullets(player.x, player.y + player.height / 2, stats.damage);
        configBullets.forEach((cb: any) => {
          // Adjust each bullet to spawn relative to the rotated nose
          // We calculate the offset from the old spawn point (roughly player.x + 40, player.y + height/2)
          // and apply it relative to the calculated nose position.
          // For simplicity and better feel, we'll just push them from the nose now.
          const offsetX = cb.x - (player.x + 40);
          const offsetY = cb.y - (player.y + player.height / 2);
          
          bulletsRef.current.push({
            ...cb,
            x: noseX + offsetX,
            y: noseY + offsetY,
            // Add a slight vy based on pitch for realism
            vy: cb.vy + player.pitch * 5
          });
        });
      }

      // --- Boss logic ---
      // Waves: Every 10 waves is a different "boss level"
      const bossVariation = Math.floor(waveRef.current.current / 10) % 3;
      // We can use this variation in the Boss rendering later if needed

      if (bossRef.current) {
        const b = bossRef.current;
        const difficultyScale = 1 + (player.score / 20000);
        
        // --- Phase Transitions ---
        if (b.phase === 1 && b.health < b.maxHealth * 0.7) {
          b.phase = 2;
          createExplosion(b.x + b.width / 2, b.y + b.height / 2, "#f97316", 3);
          shakeRef.current = 25;
        } else if (b.phase === 2 && b.health < b.maxHealth * 0.3) {
          b.phase = 3;
          createExplosion(b.x + b.width / 2, b.y + b.height / 2, "#ef4444", 4);
          shakeRef.current = 40;
        }

        // --- Movement Logic ---
        if (b.x > CANVAS_WIDTH - 250) {
          b.x -= 2 * timeScale;
        } else {
          if (b.phase === 1) {
            // Calm floating
            b.y += Math.sin(frameCount.current * 0.02) * 2 * timeScale;
          } else if (b.phase === 2) {
            // Aggressive vertical tracking
            const targetY = player.y + player.height / 2 - b.height / 2;
            b.y += (targetY - b.y) * 0.03 * timeScale;
            // Minor horizontal sway
            b.x = (CANVAS_WIDTH - 250) + Math.sin(frameCount.current * 0.05) * 50;
          } else if (b.phase === 3) {
            // Sudden "teleport" dashes or erratic movement
            if (frameCount.current % 120 === 0) {
              const prevX = b.x;
              const prevY = b.y;
              b.y = 50 + Math.random() * (CANVAS_HEIGHT - b.height - 50);
              b.x = CANVAS_WIDTH - 300 + Math.random() * 100;
              // Visual trace for teleport
              for (let i = 0; i < 10; i++) {
                particlesRef.current.push({
                  x: prevX + (b.x - prevX) * (i/10),
                  y: prevY + (b.y - prevY) * (i/10),
                  vx: 0, vy: 0, life: 0.5, maxLife: 0.5, color: "#ef4444", size: 20, type: "smoke"
                });
              }
              playSound("secondary");
            }
          }
        }

        // --- Attack Patterns ---
        b.attackTimer += timeScale;
        const attackInterval = b.phase === 1 ? 80 : b.phase === 2 ? 60 : 40;

        if (b.attackTimer > attackInterval) {
          b.attackTimer = 0;
          const dx = player.x - b.x;
          const dy = player.y - b.y;
          const angleToPlayer = Math.atan2(dy, dx);

          const bossVarScale = 1 + (bossVariation * 0.2);

          if (b.phase === 1) {
            // Pattern: Accurate aimed shots
            const bulletCount = bossVariation === 2 ? 3 : 1;
            for (let i = 0; i < bulletCount; i++) {
              const offsetAngle = (i - (bulletCount - 1) / 2) * 0.1;
              createEnemyBullet(b.x + 20, b.y + b.height / 2, Math.cos(angleToPlayer + offsetAngle) * 8, Math.sin(angleToPlayer + offsetAngle) * 8, 20, bossVariation === 1 ? "#a855f7" : "#f87171", 10);
            }
            // Pattern: Slow rotating circle
            const circleCount = 6 + bossVariation * 2;
            for (let i = 0; i < circleCount; i++) {
              const angle = (i / circleCount) * Math.PI * 2 + frameCount.current * 0.02;
              createEnemyBullet(b.x + b.width / 2, b.y + b.height / 2, Math.cos(angle) * 4, Math.sin(angle) * 4, 15, bossVariation === 2 ? "#3b82f6" : "#ef4444", 8);
            }
          } else if (b.phase === 2) {
            // Pattern: Triple spreads
            const spreadCount = bossVariation === 2 ? 5 : 3;
            for (let i = 0; i < spreadCount; i++) {
              const angleOffset = (i - (spreadCount - 1) / 2) * 0.2;
              createEnemyBullet(b.x, b.y + b.height / 2, Math.cos(angleToPlayer + angleOffset) * 10, Math.sin(angleToPlayer + angleOffset) * 10, 25, bossVariation === 1 ? "#d946ef" : "#fb923c", 12);
            }
            // Pattern: "Nova" burst occasionally
            if (frameCount.current % 180 < 60 && frameCount.current % 10 === 0) {
              const angle = Math.random() * Math.PI * 2;
              createEnemyBullet(b.x + b.width / 2, b.y + b.height / 2, Math.cos(angle) * 6, Math.sin(angle) * 6, 15, "#f97316", 6);
            }
          } else if (b.phase === 3) {
            // Pattern: High speed spiral
            const spiralAngle = frameCount.current * 0.2 * bossVarScale;
            const streams = 2 + bossVariation;
            for(let i = 0; i < streams; i++) {
              const angle = spiralAngle + (i / streams) * Math.PI * 2;
              createEnemyBullet(b.x + b.width / 2, b.y + b.height / 2, Math.cos(angle) * 12, Math.sin(angle) * 12, 20, "#fff", 8);
            }
            
            // Pattern: Targeted Barrage
            if (frameCount.current % 15 === 0) {
              createEnemyBullet(b.x, b.y + b.height / 2, (dx / 50) + (Math.random() - 0.5) * 5, (dy / 50) + (Math.random() - 0.5) * 5, 10, "#fb7185", 5);
            }
          }
        }

        // Collision with player bullets
        bulletsRef.current = bulletsRef.current.filter(bul => {
          if (
            bul.x < b.x + b.width &&
            bul.x + bul.width > b.x &&
            bul.y < b.y + b.height &&
            bul.y + bul.height > b.y
          ) {
            b.health -= bul.damage;
            createDamageIndicator(bul.x, bul.y, bul.damage, true);
            createHitEffect(bul.x, bul.y, b.phase === 3 ? "#fff" : "#ef4444");
            return false;
          }
          return true;
        });

        // Collision with player secondary
        secondaryBulletsRef.current.forEach(sb => {
          if (
            sb.x < b.x + b.width &&
            sb.x + sb.width > b.x &&
            sb.y < b.y + b.height &&
            sb.y + sb.height > b.y
          ) {
            const multi = (sb.type === "plasma" ? 1 : 10) * difficultyScale;
            b.health -= sb.damage * multi;
            if (frameCount.current % 10 === 0) {
              createDamageIndicator(sb.x, sb.y, sb.damage * multi, true);
            }
          }
        });

        if (b.health <= 0) {
          createExplosion(b.x + b.width / 2, b.y + b.height / 2, "#ef4444", 8);
          player.score += 10000 * (waveRef.current.current / 10);
          onScoreUpdate(player.score);
          setCurrentScore(player.score);
          b.active = false;
          // We wait for the wave logic to clear the ref
        } else {
          setBoss({ ...b });
        }
      }
      // --- End Boss logic ---

      // Update Bullets
      bulletsRef.current = bulletsRef.current.filter(b => {
        b.x += b.vx || BULLET_SPEED;
        b.y += (b.vy || 0) * timeScale;
        
        // Bullet trails
        if (frameCount.current % 2 === 0) {
          particlesRef.current.push({
            x: b.x, 
            y: b.y + b.height / 2,
            vx: -1 - Math.random() * 2,
            vy: (Math.random() - 0.5) * 1,
            life: 0.3, maxLife: 0.3,
            color: b.color || '#fbbf24', size: 1 + Math.random() * 2,
            type: 'fire'
          });
        }
        
        return b.x < CANVAS_WIDTH && b.y > -50 && b.y < CANVAS_HEIGHT + 50;
      });

      // Update Secondary Bullets
      secondaryBulletsRef.current = secondaryBulletsRef.current.filter(sb => {
        if (sb.type === 'missile') {
          // Homing logic
          if (!sb.target || sb.target.health <= 0 || sb.target.x < 0) {
            sb.target = enemiesRef.current.find(e => e.x > sb.x) || null;
          }
          if (sb.target) {
            const dx = sb.target.x + sb.target.width / 2 - sb.x;
            const dy = sb.target.y + sb.target.height / 2 - sb.y;
            const angle = Math.atan2(dy, dx);
            sb.vx = (sb.vx + Math.cos(angle) * 1.2) * 0.95;
            sb.vy = (sb.vy + Math.sin(angle) * 1.2) * 0.95;
          } else {
            sb.vx += 0.5;
            sb.vy *= 0.98;
          }
          sb.x += sb.vx;
          sb.y += sb.vy;
          
          // Exhaust particles
          if (frameCount.current % 2 === 0) {
            particlesRef.current.push({
              x: sb.x, y: sb.y + sb.height / 2,
              vx: -sb.vx * 0.5, vy: -sb.vy * 0.5,
              life: 0.5, maxLife: 0.5,
              color: '#f97316', size: 2, type: 'fire'
            });
          }
        } else if (sb.type === 'plasma') {
          sb.x += sb.vx;
          sb.size = (sb.size || 0) + 0.1;
          // Plasma particles
          particlesRef.current.push({
            x: sb.x + Math.random() * sb.width, 
            y: sb.y + Math.random() * sb.height,
            vx: -1, vy: (Math.random() - 0.5) * 2,
            life: 0.3, maxLife: 0.3,
            color: '#c026d3', size: 5, type: 'fire'
          });
        } else if (sb.type === 'energy-orb') {
          sb.x += sb.vx;
          sb.y += sb.vy;
          // Pulse size
          sb.size = 30 + Math.sin(frameCount.current * 0.1) * 10;
          // Energy particles
          if (frameCount.current % 1 === 0) {
            particlesRef.current.push({
              x: sb.x + (Math.random() - 0.5) * 30,
              y: sb.y + (Math.random() - 0.5) * 30,
              vx: -sb.vx * 0.2, vy: (Math.random() - 0.5) * 2,
              life: 0.4, maxLife: 0.4,
              color: '#facc15', size: 4, type: 'fire'
            });
          }
        } else if (sb.type === 'lightning') {
          sb.x += sb.vx;
          sb.y += sb.vy;
          // Erratic movement for lightning
          sb.vy += (Math.random() - 0.5) * 4;
          if (frameCount.current % 1 === 0) {
            particlesRef.current.push({
              x: sb.x, y: sb.y,
              vx: 0, vy: 0,
              life: 0.2, maxLife: 0.2,
              color: '#60a5fa', size: 10, type: 'smoke'
            });
          }
        } else if (sb.type === 'homing-missile') {
          if (!sb.target || sb.target.health <= 0 || sb.target.x < 0) {
            sb.target = enemiesRef.current.find(e => e.x > sb.x) || null;
          }
          if (sb.target) {
            const dx = sb.target.x + sb.target.width / 2 - sb.x;
            const dy = sb.target.y + sb.target.height / 2 - sb.y;
            const dist = Math.sqrt(dx * dx + dy * dy);
            const targetAngle = Math.atan2(dy, dx);
            const currentAngle = Math.atan2(sb.vy, sb.vx);
            const diff = Math.atan2(Math.sin(targetAngle - currentAngle), Math.cos(targetAngle - currentAngle));
            
            const turnSpeed = 0.15;
            const newAngle = currentAngle + diff * turnSpeed;
            const speed = 12;
            sb.vx = Math.cos(newAngle) * speed;
            sb.vy = Math.sin(newAngle) * speed;
          } else {
            sb.vx += 0.8;
            sb.x += sb.vx;
            sb.y += sb.vy;
          }
          sb.x += sb.vx;
          sb.y += sb.vy;
          
          if (frameCount.current % 1 === 0) {
            particlesRef.current.push({
              x: sb.x, y: sb.y,
              vx: -sb.vx * 0.3, vy: -sb.vy * 0.3,
              life: 0.4, maxLife: 0.4,
              color: '#34d399', size: 2, type: 'fire'
            });
          }
        }

        return sb.x < CANVAS_WIDTH && sb.x > -100 && sb.y > -100 && sb.y < CANVAS_HEIGHT + 100 && (sb.life === undefined || sb.life > 0);
      });

      // Wave Management Logic
      if (!waveRef.current.isTransitioning) {
        if (waveRef.current.current % 10 === 0) {
          // Boss Wave
          if (!bossRef.current && enemiesRef.current.length === 0) {
            const bossMaxHp = 2000 * Math.pow(1.5, Math.floor(waveRef.current.current / 10) - 1);
            const newBoss: Boss = {
              id: `boss-${waveRef.current.current}`,
              x: CANVAS_WIDTH + 100,
              y: CANVAS_HEIGHT / 2 - 100,
              width: 200,
              height: 200,
              health: bossMaxHp,
              maxHealth: bossMaxHp,
              phase: 1,
              active: true,
              attackTimer: 0
            };
            setBoss(newBoss);
            bossRef.current = newBoss;
          } else if (bossRef.current && bossRef.current.active === false) {
            // Boss defeated
            bossRef.current = null;
            setBoss(null);
            waveRef.current.isTransitioning = true;
            waveRef.current.timer = 180; // 3 seconds delay
          }
        } else {
          // Regular Wave
          const currentWave = waveRef.current;
          const spawnChance = (0.015 + (currentWave.current * 0.002)) * diffSettings.spawnRateMult;
          
          if (currentWave.spawned < currentWave.total) {
            if (Math.random() < spawnChance && enemiesRef.current.length < 12) {
              const formationSeed = Math.random();
              const formationId = `f-${frameCount.current}`;
              
              if (formationSeed < 0.2 + (currentWave.current * 0.01)) { // V-Formation
                const types: Enemy['type'][] = ['scout', 'basic', 'scout'];
                const centerX = CANVAS_WIDTH + 50;
                const centerY = 100 + Math.random() * (CANVAS_HEIGHT - 200);
                
                types.forEach((type, i) => {
                  const offsetX = i * 40;
                  const offsetY = (i - 1) * 60;
                  spawnEnemy(type, centerX + offsetX, centerY + offsetY, formationId, { x: offsetX, y: offsetY });
                  waveRef.current.spawned++;
                });
              } else if (formationSeed < 0.3 + (currentWave.current * 0.01)) { // Vertical Line
                const count = 3;
                const centerY = 100 + Math.random() * (CANVAS_HEIGHT - 300);
                for (let i = 0; i < count; i++) {
                  spawnEnemy('basic', CANVAS_WIDTH + 50, centerY + i * 50, formationId, { x: 0, y: i * 50 });
                  waveRef.current.spawned++;
                }
              } else {
                // Regular single spawn
                const types: Enemy['type'][] = ['basic', 'fast', 'tank', 'scout', 'bomber'];
                const type = types[Math.floor(Math.random() * types.length)];
                spawnEnemy(type, CANVAS_WIDTH + 50, Math.random() * (CANVAS_HEIGHT - 50));
                waveRef.current.spawned++;
              }
            }
          } else if (enemiesRef.current.length === 0) {
            // Wave cleared
            waveRef.current.isTransitioning = true;
            waveRef.current.timer = 120; // 2 seconds delay
          }
        }
      } else {
        // Transitioning to next wave
        waveRef.current.timer--;
        if (waveRef.current.timer <= 0) {
          waveRef.current.current++;
          waveRef.current.spawned = 0;
          waveRef.current.total = 8 + waveRef.current.current * 4;
          waveRef.current.isTransitioning = false;
          setWave(waveRef.current.current);
        }
      }

      // Enemy AI & Shooting Logic
      enemiesRef.current.forEach(e => {
        const dx = player.x + player.width / 2 - e.x;
        const dy = player.y + player.height / 2 - (e.y + e.height / 2);
        const angle = Math.atan2(dy, dx);
        
        let shootOpportunity = false;
        const distToPlayer = Math.sqrt(dx*dx + dy*dy);
        
        // Attack Patterns per Type
        if (e.type === 'tank') {
          if (distToPlayer < 600 && Math.random() < 0.02) {
            // Triple Spread
            for (let i = -1; i <= 1; i++) {
              createEnemyBullet(e.x, e.y + e.height/2, Math.cos(angle + i*0.2) * 5, Math.sin(angle + i*0.2) * 5, 25, '#ef4444', 12);
            }
          }
        } else if (e.type === 'bomber') {
          if (distToPlayer < 400 && Math.random() < 0.015) {
            // Circular burst
            for (let i = 0; i < 8; i++) {
              const a = (i / 8) * Math.PI * 2;
              createEnemyBullet(e.x, e.y + e.height/2, Math.cos(a) * 4, Math.sin(a) * 4, 15, '#f97316', 8);
            }
          }
        } else if (e.type === 'scout') {
          if (distToPlayer < 500 && Math.random() < 0.01) {
            createEnemyBullet(e.x, e.y + e.height/2, Math.cos(angle) * 10, Math.sin(angle) * 10, 10, '#84cc16', 6);
          }
        } else if (e.type === 'basic' || e.type === 'fast') {
          if (Math.random() < 0.008) {
            createEnemyBullet(e.x, e.y + e.height/2, Math.cos(angle) * 8, Math.sin(angle) * 8, 12, '#ef4444', 6);
          }
        }
      });

      // Update Enemy Bullets
      enemyBulletsRef.current = enemyBulletsRef.current.filter(eb => {
        eb.x += eb.vx * timeScale;
        eb.y += eb.vy * timeScale;

        // Collision with player
        if (
          eb.x < player.x + player.width &&
          eb.x + eb.width > player.x &&
          eb.y < player.y + player.height &&
          eb.y + eb.height > player.y
        ) {
          const isShielding = (effectTimersRef.current.shield || 0) > frameCount.current;
          if (!isShielding) {
            player.health -= eb.damage;
            playSound('hit');
            setHealth(Math.max(0, player.health));
            createHitEffect(eb.x, eb.y, '#ef4444');
            damageFlashRef.current = 1.0;
            shakeRef.current = Math.max(shakeRef.current, 15);
            if (player.health <= 0) {
              onGameOver(player.score);
            }
          } else {
            createHitEffect(eb.x, eb.y, '#60a5fa');
            shakeRef.current = Math.max(shakeRef.current, 5);
          }
          return false;
        }

        return eb.x > -50;
      });

      // Update Enemies
      const isInvincible = (effectTimersRef.current.shield || 0) > frameCount.current;
      
      enemiesRef.current = enemiesRef.current.filter(e => {
        const difficultyScale = 1 + (player.score / 20000);
        const actualSpeed = e.speed * timeScale * difficultyScale;
        
        // --- AI STATE MACHINE ---
        if (e.hitTimer && e.hitTimer > 0) e.hitTimer--;
        
        if (e.x > CANVAS_WIDTH - 150) {
          e.state = 'approaching';
        } else {
          e.state = 'hunting';
        }

        // --- DODGING LOGIC ---
        const nearestBullet = bulletsRef.current.find(b => 
          b.x < e.x && b.x > e.x - 200 && 
          Math.abs(b.y + b.height / 2 - (e.y + e.height / 2)) < 80
        );

        if (nearestBullet && (!e.evadeTimer || e.evadeTimer <= 0)) {
          e.targetY = e.y + (nearestBullet.y < e.y + e.height / 2 ? 80 : -80);
          e.evadeTimer = 15;
          e.state = 'evading';
        }

        if (e.evadeTimer && e.evadeTimer > 0) {
          e.evadeTimer--;
          if (e.targetY !== undefined) {
            e.y += (e.targetY - e.y) * 0.15 * timeScale;
          }
          e.x -= actualSpeed * 0.8; // Slow down slightly while dodging
        } else {
          // --- MOVEMENT PATTERNS ---
          e.x -= actualSpeed;

          // If in a formation, try to maintain relative vertical position
          if (e.formationId && e.formationOffset) {
            // Gradually realign to formation offset if drift happened
            // (We don't force it to be rigid so it looks natural)
            const targetY = e.y; // Placeholder for more complex relative logic if ended
          }

          switch(e.type) {
            case 'tank':
              // Intercept player vertically
              e.y += (player.y + player.height / 2 - (e.y + e.height / 2)) * 0.03 * timeScale;
              break;
            case 'scout':
              // Fast zig-zag
              e.y += Math.sin(frameCount.current * 0.2 + (e.yOffset || 0)) * 6 * timeScale;
              break;
            case 'fast':
              // Dashing
              if (frameCount.current % 100 < 15) {
                e.x -= actualSpeed * 2;
                e.y += (player.y - e.y) * 0.05; // Slightly homing during dash
              }
              break;
            case 'bomber':
              // Orbiting-like vertical drift
              e.y += Math.cos(frameCount.current * 0.04 + (e.yOffset || 0)) * 3 * timeScale;
              break;
            case 'basic':
              e.y += Math.sin(frameCount.current * 0.06 + (e.yOffset || 0)) * 1.5 * timeScale;
              break;
          }
        }

        // Boundary checks for vertical movement
        if (e.y < 0) e.y = 0;
        if (e.y > CANVAS_HEIGHT - e.height) e.y = CANVAS_HEIGHT - e.height;
        
        // Collision with player
        if (
          e.x < player.x + player.width &&
          e.x + e.width > player.x &&
          e.y < player.y + player.height &&
          e.y + e.height > player.y
        ) {
          if (!isInvincible) {
            player.health -= 20;
            playSound('hit');
            setHealth(Math.max(0, player.health));
            createExplosion(e.x + e.width / 2, e.y + e.height / 2, '#ef4444');
            damageFlashRef.current = 1.0;
            shakeRef.current = Math.max(shakeRef.current, 30);
            if (player.health <= 0) {
              onGameOver(player.score);
              return false;
            }
          } else {
            createExplosion(e.x + e.width / 2, e.y + e.height / 2, '#60a5fa');
            player.score += 5; // Small bonus for ramming shield
            shakeRef.current = Math.max(shakeRef.current, 10);
          }
          return false;
        }

        // Collision with bullets
        const bulletHit = bulletsRef.current.find(b => 
          b.x < e.x + e.width &&
          b.x + b.width > e.x &&
          b.y < e.y + e.height &&
          b.y + b.height > e.y
        );

        if (bulletHit) {
          bulletsRef.current = bulletsRef.current.filter(b => b !== bulletHit);
          e.health -= bulletHit.damage;
          e.hitTimer = 5;
          createDamageIndicator(bulletHit.x, bulletHit.y, bulletHit.damage, upgrades.damage > 2);
          
          if (e.health <= 0) {
            player.score += (e.type === 'tank' ? 100 : e.type === 'bomber' ? 60 : e.type === 'scout' ? 30 : 10);
            onScoreUpdate(player.score);
            setCurrentScore(player.score);
            createExplosion(e.x + e.width / 2, e.y + e.height / 2, 
              e.type === 'tank' ? '#991b1b' : e.type === 'bomber' ? '#7c2d12' : '#fbbf24', e.type === 'tank' ? 2 : 1);
            return false;
          } else {
            // Impact flash
            const bulletColor = upgrades.damage > 2 ? '#22d3ee' : '#fbbf24';
            createHitEffect(bulletHit.x, bulletHit.y, bulletColor);
          }
        }

        // Collision with secondary bullets
        secondaryBulletsRef.current.forEach(sb => {
          const hit = sb.x < e.x + e.width &&
                      sb.x + sb.width > e.x &&
                      sb.y < e.y + e.height &&
                      sb.y + sb.height > e.y;
          
          if (hit) {
            if (sb.type === 'missile') {
              e.health -= sb.damage;
              e.hitTimer = 5;
              createDamageIndicator(sb.x, sb.y, sb.damage, true);
              sb.life = 0; // Destroy missile
              createExplosion(sb.x, sb.y, '#f97316', 0.5);
            } else if (sb.type === 'plasma') {
              e.health -= sb.damage; // Continuous damage
              e.hitTimer = 2;
              if (frameCount.current % 10 === 0) {
                createDamageIndicator(e.x + e.width / 2, e.y, sb.damage * 10, false);
              }
              if (frameCount.current % 5 === 0) {
                createHitEffect(e.x + Math.random() * e.width, e.y + Math.random() * e.height, '#c026d3');
              }
            } else if (sb.type === 'laser') {
              e.health -= sb.damage;
              e.hitTimer = 3;
              if (frameCount.current % 5 === 0) {
                createDamageIndicator(e.x + e.width / 2, e.y + Math.random() * 20, sb.damage, true);
              }
            }

            if (e.health <= 0) {
              player.score += (e.type === 'tank' ? 100 : e.type === 'bomber' ? 60 : e.type === 'scout' ? 30 : 10);
              onScoreUpdate(player.score);
              setCurrentScore(player.score);
              createExplosion(e.x + e.width / 2, e.y + e.height / 2, 
                e.type === 'tank' ? '#991b1b' : e.type === 'bomber' ? '#7c2d12' : '#fbbf24', e.type === 'tank' ? 2 : 1);
              return;
            }
          }
        });

        return e.health > 0 && e.x > -e.width;
      });

      // Spawn PowerUps
      if (Math.random() < POWERUP_SPAWN_RATE) {
        const types: PowerUpType[] = ['shield', 'rapidFire', 'repair', 'slowmo'];
        const type = types[Math.floor(Math.random() * types.length)];
        powerUpsRef.current.push({
          x: CANVAS_WIDTH,
          y: Math.random() * (CANVAS_HEIGHT - 30),
          width: 30,
          height: 30,
          speed: 1.5,
          type
        });
      }

      // Update PowerUps
      powerUpsRef.current = powerUpsRef.current.filter(p => {
        p.x -= p.speed * timeScale;

        // Collision with player
        if (
          p.x < player.x + player.width &&
          p.x + p.width > player.x &&
          p.y < player.y + player.height &&
          p.y + p.height > player.y
        ) {
          playSound('powerup');
          if (p.type === 'repair') {
            player.health = Math.min(100, player.health + 30);
            setHealth(player.health);
            createExplosion(p.x + p.width / 2, p.y + p.height / 2, '#22c55e');
          } else {
            effectTimersRef.current[p.type] = frameCount.current + POWERUP_DURATION;
            let explosionColor = '#f59e0b'; // rapidFire
            if (p.type === 'shield') explosionColor = '#3b82f6';
            if (p.type === 'slowmo') explosionColor = '#a855f7'; // Purple for slowmo
            createExplosion(p.x + p.width / 2, p.y + p.height / 2, explosionColor);
          }
          return false;
        }
        return p.x > -p.width;
      });

      // Update Active Effects for HUD (every few frames)
      if (frameCount.current % 5 === 0) {
        
        // Secondary Cooldown Update
        if (stats.secondaryWeapon > 0) {
          const maxCooldown = 
            stats.secondaryWeapon === 1 ? 120 : 
            stats.secondaryWeapon === 2 ? 180 : 
            stats.secondaryWeapon === 3 ? 300 : 
            stats.secondaryWeapon === 4 ? 200 : 400;
          setSecondaryCooldownPercent(Math.max(0, secondaryCooldownRef.current / maxCooldown));
        }

        const effects: { type: PowerUpType; remaining: number }[] = [];
        (['shield', 'rapidFire'] as PowerUpType[]).forEach(type => {
          const timer = effectTimersRef.current[type] || 0;
          if (timer > frameCount.current) {
            effects.push({ type, remaining: (timer - frameCount.current) / POWERUP_DURATION });
          }
        });
        setActiveEffects(effects);
      }

      // Update Particles
      particlesRef.current = particlesRef.current.filter(p => {
        p.x += p.vx * timeScale;
        p.y += p.vy * timeScale;
        
        if (p.type === 'smoke') {
          p.vx *= (1 - 0.03 * timeScale);
          p.vy *= (1 - 0.03 * timeScale);
          p.size += 0.4 * timeScale;
        } else if (p.type === 'spark') {
          p.vx *= (1 - 0.06 * timeScale);
          p.vy *= (1 - 0.06 * timeScale);
        } else if (p.type === 'debris') {
          p.vx *= (1 - 0.02 * timeScale);
          p.vy *= (1 - 0.02 * timeScale);
          if (p.angle !== undefined && p.spin !== undefined) {
            p.angle += p.spin * timeScale;
            p.spin *= (1 - 0.01 * timeScale);
          }
        }

        p.life -= 0.015 * timeScale;
        return p.life > 0;
      });

      // Screen shake damping
      if (shakeRef.current > 0) {
        shakeRef.current *= 0.9;
        if (shakeRef.current < 0.1) shakeRef.current = 0;
      }

      // Update Clouds
      cloudsRef.current.forEach(c => {
        c.x -= c.speed * timeScale;
        if (c.x < -c.size) c.x = CANVAS_WIDTH + c.size;
      });

      // Update Damage Texts
      damageTextsRef.current = damageTextsRef.current.filter(dt => {
        dt.y += dt.vy * timeScale;
        dt.life -= 0.02 * timeScale;
        return dt.life > 0;
      });

      requestRef.current = requestAnimationFrame(update);
      draw();
    };


    update();
    return () => {
      cancelAnimationFrame(requestRef.current);
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mousedown', handleMouseDown as any);
      window.removeEventListener('mouseup', handleMouseUp as any);
      window.removeEventListener('contextmenu', handleContextMenu);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('touchstart', handleMouseMove);
      window.removeEventListener('touchend', handleMouseUp as any);
    };
  }, [onGameOver, onScoreUpdate, isPaused]);

  return (
    <>
      <div className="absolute inset-0 z-0">
        <canvas 
          ref={canvasRef}
          width={CANVAS_WIDTH}
          height={CANVAS_HEIGHT}
          className="w-full h-full object-contain"
        />
      </div>
      
      {/* Wave Announcement */}
      <AnimatePresence>
        {waveRef.current.isTransitioning && waveRef.current.timer > 30 && (
          <motion.div 
            initial={{ opacity: 0, scale: 0.5, y: -100 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 1.5, y: 100 }}
            className="absolute inset-0 flex flex-col items-center justify-center z-40 pointer-events-none"
          >
            <div className="bg-slate-900/80 backdrop-blur-xl px-12 py-8 rounded-full border-2 border-blue-500/50 shadow-[0_0_100px_rgba(59,130,246,0.2)] flex flex-col items-center">
              <span className="text-blue-400 font-bold tracking-[0.5em] uppercase mb-2">Preparar para</span>
              <h1 className="text-7xl font-black italic uppercase text-white font-display tracking-tighter">
                {waveRef.current.current % 10 === 9 ? 'Confronto Final' : `Onda ${wave + 1}`}
              </h1>
              <div className="w-32 h-1 bg-blue-500 mt-4 rounded-full" />
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* HUD overlays */}
      <div className="absolute top-6 left-6 flex flex-col gap-2 pointer-events-none z-10">
        <div className="flex items-center gap-3 bg-slate-900/50 backdrop-blur-md p-3 rounded-xl border border-slate-700">
          <div className="w-48 h-3 bg-slate-800 rounded-full overflow-hidden border border-slate-700">
            <motion.div 
              className="h-full bg-gradient-to-r from-red-500 to-green-500 shadow-[0_0_10px_rgba(34,197,94,0.3)]"
              initial={{ width: "100%" }}
              animate={{ width: `${health}%` }}
              transition={{ type: "spring", bounce: 0, duration: 0.3 }}
            />
          </div>
          <span className="text-[10px] font-black uppercase text-slate-400 tracking-wider">Integridade</span>
        </div>



        {/* Secondary Weapon Status */}
        {stats.secondaryWeapon > 0 && (
          <div className="flex items-center gap-3 bg-slate-900/50 backdrop-blur-md p-3 rounded-xl border border-slate-700">
            <div className="w-48 h-3 bg-slate-800 rounded-full overflow-hidden border border-slate-700 relative">
              <motion.div 
                className="h-full bg-orange-500 shadow-[0_0_10px_rgba(249,115,22,0.3)]"
                animate={{ width: `${(1 - secondaryCooldownPercent) * 100}%` }}
                transition={{ type: "spring", bounce: 0, duration: 0.3 }}
              />
              {secondaryCooldownPercent > 0 && (
                <div className="absolute inset-0 flex items-center justify-center">
                  <span className="text-[8px] font-black text-white uppercase tracking-tighter">Recarregando</span>
                </div>
              )}
            </div>
            <div className="flex flex-col">
              <span className="text-[9px] font-black uppercase text-orange-400 leading-none">
                {UPGRADES_CONFIG.secondaryWeapon.levels[stats.secondaryWeapon]}
              </span>
              <span className="text-[7px] font-bold text-slate-500 uppercase tracking-widest mt-1">[ESPAÇO] PARA ATIVAR</span>
            </div>
          </div>
        )}

        {/* Active PowerUps HUD */}
        <div className="flex gap-2">
          {activeEffects.map((effect) => (
            <div key={effect.type} className="flex flex-col gap-1 w-24 bg-slate-900/50 backdrop-blur-md p-2 rounded-lg border border-slate-700">
              <div className="flex items-center justify-between">
                {effect.type === 'shield' ? (
                  <Shield className="w-3 h-3 text-blue-400" />
                ) : effect.type === 'slowmo' ? (
                  <RotateCcw className="w-3 h-3 text-purple-400" />
                ) : (
                  <Zap className="w-3 h-3 text-yellow-400" />
                )}
                <span className="text-[8px] font-black uppercase text-slate-400">
                  {effect.type === 'slowmo' ? 'Slow Motion' : effect.type === 'shield' ? 'Escudo' : 'Cadência'}
                </span>
              </div>
              <div className="h-1 bg-slate-800 rounded-full overflow-hidden">
                <div 
                  className={`h-full ${
                    effect.type === 'shield' ? 'bg-blue-400' : 
                    effect.type === 'slowmo' ? 'bg-purple-400' : 
                    'bg-yellow-400'
                  }`}
                  style={{ width: `${effect.remaining * 100}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="absolute top-6 right-6 flex flex-col items-end gap-3 z-10">
        <div className="bg-slate-900/50 backdrop-blur-md px-6 py-3 rounded-xl border border-slate-700 flex flex-col items-end pointer-events-none text-right">
          <span className="text-[10px] font-bold text-blue-400 uppercase tracking-[0.2em] mb-1">Onda</span>
          <span className="text-4xl font-black tabular-nums italic leading-none font-display mb-2">{wave}</span>
          <span className="text-[10px] font-bold text-slate-500 uppercase tracking-[0.2em] mb-1">Pontuação</span>
          <span className="text-2xl font-black tabular-nums italic leading-none font-display">{currentScore}</span>
        </div>
        
        <motion.button
          whileHover={{ scale: 1.1 }}
          whileTap={{ scale: 0.95 }}
          onClick={onTogglePause}
          className="p-3 bg-slate-900/50 backdrop-blur-md rounded-xl border border-slate-700 text-slate-400 hover:text-white hover:bg-slate-800 transition-all pointer-events-auto"
          title="Pausar Jogo (P)"
        >
          {isPaused ? <Play className="w-6 h-6" fill="currentColor" /> : <Pause className="w-6 h-6" fill="currentColor" />}
        </motion.button>
      </div>

      {isPaused && (
        <div className="absolute inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex flex-col items-center justify-center pointer-events-auto">
          <motion.div 
            initial={{ scale: 0.9, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="bg-slate-800 p-8 rounded-3xl border-2 border-blue-500/50 shadow-[0_0_50px_rgba(59,130,246,0.3)] flex flex-col items-center gap-6"
          >
            <h2 className="text-5xl font-black italic uppercase text-blue-400 tracking-tighter">Jogo Pausado</h2>
            <p className="text-slate-400 uppercase tracking-widest text-sm font-bold">Pressione P para Retomar</p>
            <motion.button
              whileHover={{ scale: 1.1 }}
              whileTap={{ scale: 0.95 }}
              onClick={onTogglePause}
              className="mt-4 flex items-center gap-3 bg-blue-500 hover:bg-blue-400 text-white px-8 py-4 rounded-full font-black text-xl shadow-xl transition-all uppercase italic"
            >
              <Play fill="currentColor" />
              Retomar
            </motion.button>
          </motion.div>
        </div>
      )}

      {/* Target Reticle */}
      <div className="absolute inset-0 pointer-events-none z-50 overflow-hidden">
        <motion.div 
          className="absolute flex items-center justify-center"
          animate={{ 
            x: reticlePos.x - 24, 
            y: reticlePos.y - 24,
            scale: isFiringState ? 0.8 : (secondaryCooldownPercent === 0 && stats.secondaryWeapon > 0 ? [1, 1.15, 1] : 1),
          }}
          transition={{ 
            type: "spring", 
            damping: 20, 
            stiffness: 300,
            scale: { repeat: secondaryCooldownPercent === 0 && stats.secondaryWeapon > 0 ? Infinity : 0, duration: 1 }
          }}
        >
          {/* Main Ring */}
          <div className={`w-12 h-12 border-2 rounded-full transition-colors duration-300 shadow-[0_0_15px_rgba(59,130,246,0.2)] ${
            secondaryCooldownPercent === 0 && stats.secondaryWeapon > 0 
              ? 'border-blue-400 shadow-[0_0_20px_rgba(96,165,250,0.5)]' 
              : 'border-blue-400/30'
          }`}>
            {/* Spinning element when firing */}
            <AnimatePresence>
              {isFiringState && (
                <motion.div 
                  initial={{ rotate: 0 }}
                  animate={{ rotate: 360 }}
                  transition={{ repeat: Infinity, duration: 1, ease: "linear" }}
                  className="absolute inset-0 border-t-2 border-blue-400 rounded-full"
                />
              )}
            </AnimatePresence>
          </div>

          {/* Crosshairs */}
          <div className={`w-1 h-3 bg-blue-400 absolute transition-all duration-300 ${secondaryCooldownPercent === 0 && stats.secondaryWeapon > 0 ? 'opacity-100' : 'opacity-40'}`} style={{ top: -4 }} />
          <div className={`w-1 h-3 bg-blue-400 absolute transition-all duration-300 ${secondaryCooldownPercent === 0 && stats.secondaryWeapon > 0 ? 'opacity-100' : 'opacity-40'}`} style={{ bottom: -4 }} />
          <div className={`w-3 h-1 bg-blue-400 absolute transition-all duration-300 ${secondaryCooldownPercent === 0 && stats.secondaryWeapon > 0 ? 'opacity-100' : 'opacity-40'}`} style={{ left: -4 }} />
          <div className={`w-3 h-1 bg-blue-400 absolute transition-all duration-300 ${secondaryCooldownPercent === 0 && stats.secondaryWeapon > 0 ? 'opacity-100' : 'opacity-40'}`} style={{ right: -4 }} />
          
          {/* Center Glow */}
          <div className={`w-1.5 h-1.5 rounded-full shadow-[0_0_10px_rgba(255,255,255,0.8)] transition-all duration-300 ${
            secondaryCooldownPercent === 0 && stats.secondaryWeapon > 0 ? 'bg-white scale-150' : 'bg-blue-400/60 scale-100'
          }`} />

          {/* Charge Effect */}
          {secondaryCooldownPercent === 0 && stats.secondaryWeapon > 0 && (
            <motion.div
              initial={{ scale: 0.5, opacity: 0 }}
              animate={{ scale: 1.5, opacity: [0, 0.5, 0] }}
              transition={{ repeat: Infinity, duration: 2 }}
              className="absolute w-12 h-12 rounded-full bg-blue-400/20 blur-md"
            />
          )}
        </motion.div>
      </div>
    </>
  );
}
