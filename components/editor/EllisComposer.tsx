'use client';

import { useState, useRef, useCallback } from 'react';
import { Send, X, CornerDownLeft } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

interface EllisComposerProps {
  onSend: (message: string) => void;
  disabled?: boolean;
}

const SKILLS = [
  { id: 'find-argument', name: 'Find the argument', desc: 'Identify the core point' },
  { id: 'tighten', name: 'Tighten this section', desc: 'Remove filler' },
  { id: 'check-meaning', name: 'Does this say what I think?', desc: 'Clarity check' },
  { id: 'headline', name: 'Suggest a headline', desc: 'Title ideas' },
  { id: 'check-voice', name: 'Check against my voice', desc: 'Style consistency' },
  { id: 'brainstorm', name: 'Brainstorm next steps', desc: 'Where to go from here' },
];

export function EllisComposer({ onSend, disabled }: EllisComposerProps) {
  const [input, setInput] = useState('');
  const [showSkills, setShowSkills] = useState(false);
  const [skillFilter, setSkillFilter] = useState('');
  const [selectedSkill, setSelectedSkill] = useState<typeof SKILLS[0] | null>(null);
  const [hoveredIndex, setHoveredIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const filteredSkills = SKILLS.filter(skill =>
    !skillFilter || skill.name.toLowerCase().includes(skillFilter.toLowerCase())
  );

  const handleInputChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    setInput(value);

    if (value === '/') {
      setShowSkills(true);
      setSkillFilter('');
      setHoveredIndex(0);
    } else if (value.startsWith('/')) {
      setShowSkills(true);
      setSkillFilter(value.slice(1));
      setHoveredIndex(0);
    } else if (showSkills && !selectedSkill) {
      setShowSkills(false);
    }
  }, [showSkills, selectedSkill]);

  const selectSkill = useCallback((skill: typeof SKILLS[0]) => {
    setSelectedSkill(skill);
    setShowSkills(false);
    setInput('');
    inputRef.current?.focus();
  }, []);

  const handleSend = useCallback(() => {
    const message = selectedSkill 
      ? `[${selectedSkill.name}] ${input.trim()}`
      : input.trim();
    
    if (message) {
      onSend(message);
      setInput('');
      setSelectedSkill(null);
    }
  }, [selectedSkill, input, onSend]);

  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (showSkills && !selectedSkill) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setHoveredIndex(prev => Math.min(prev + 1, filteredSkills.length - 1));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setHoveredIndex(prev => Math.max(prev - 1, 0));
      } else if (e.key === 'Enter' && filteredSkills.length > 0) {
        e.preventDefault();
        selectSkill(filteredSkills[hoveredIndex]);
      } else if (e.key === 'Escape') {
        setShowSkills(false);
        setInput('');
      }
      return;
    }

    if (e.key === 'Enter' && !e.shiftKey && input.trim()) {
      e.preventDefault();
      handleSend();
    }

    if (e.key === 'Backspace' && selectedSkill && !input) {
      e.preventDefault();
      setSelectedSkill(null);
    }
  }, [showSkills, selectedSkill, filteredSkills, hoveredIndex, input, selectSkill, handleSend]);

  const removeSkill = useCallback(() => {
    setSelectedSkill(null);
    inputRef.current?.focus();
  }, []);

  return (
    <div className="relative">
      <AnimatePresence>
        {showSkills && !selectedSkill && (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            transition={{ type: 'spring', stiffness: 400, damping: 30 }}
            className="absolute bottom-full left-0 right-0 mb-2 rounded-xl overflow-hidden z-50"
            style={{ 
              background: 'var(--bg-panel)',
              boxShadow: 'var(--shadow-lg)',
              border: '1px solid var(--border-subtle)'
            }}
          >
            <div 
              className="flex items-center justify-between px-3 py-2 border-b"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <span className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
                Skills
              </span>
              <span className="text-xs flex-shrink-0" style={{ color: 'var(--text-tertiary)' }}>
                {filteredSkills.length}
              </span>
            </div>
            <div className="max-h-64 overflow-y-auto py-1">
              {filteredSkills.length === 0 ? (
                <div className="px-3 py-3 text-center text-sm" style={{ color: 'var(--text-secondary)' }}>
                  No match
                </div>
              ) : (
                filteredSkills.map((skill, index) => (
                  <div
                    key={skill.id}
                    onClick={() => selectSkill(skill)}
                    onMouseEnter={() => setHoveredIndex(index)}
                    className="flex items-center justify-between px-3 py-2 cursor-pointer transition-colors"
                    style={{ 
                      background: hoveredIndex === index ? 'rgba(0,0,0,0.04)' : 'transparent' 
                    }}
                  >
                    <div className="flex-1 min-w-0">
                      <span 
                        className="text-sm font-medium block truncate"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        {skill.name}
                      </span>
                      <span 
                        className="text-xs truncate block"
                        style={{ color: 'var(--text-tertiary)' }}
                      >
                        {skill.desc}
                      </span>
                    </div>
                    {hoveredIndex === index && (
                      <div 
                        className="flex items-center justify-center w-5 h-5 rounded flex-shrink-0 ml-2"
                        style={{ background: 'var(--bg-canvas)' }}
                      >
                        <CornerDownLeft className="w-3 h-3" style={{ color: 'var(--text-tertiary)' }} />
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div 
        className="flex items-center gap-2 rounded-full"
        style={{
          background: 'var(--bg-canvas)',
          padding: '6px 6px 6px 12px',
        }}
      >
        {selectedSkill && (
          <div 
            className="flex items-center gap-1 px-2 py-0.5 rounded-full flex-shrink-0"
            style={{ 
              background: '#EDE9FE',
              color: '#7C3AED',
              whiteSpace: 'nowrap',
              maxWidth: '120px'
            }}
          >
            <span className="text-xs font-medium truncate">{selectedSkill.name}</span>
            <button
              onClick={removeSkill}
              className="hover:opacity-70 transition-opacity flex-shrink-0"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        )}
        
        <input
          ref={inputRef}
          type="text"
          value={input}
          onChange={handleInputChange}
          onKeyDown={handleKeyDown}
          placeholder={selectedSkill ? 'Context...' : 'Ask Ellis or /'}
          className="flex-1 min-w-0 border-none outline-none bg-transparent text-sm"
          style={{ 
            color: 'var(--text-primary)',
            fontFamily: 'var(--font-sans)'
          }}
          disabled={disabled}
        />

        <button
          onClick={handleSend}
          disabled={disabled || (!input.trim() && !selectedSkill)}
          className="flex items-center justify-center rounded-full transition-all flex-shrink-0"
          style={{
            width: '28px',
            height: '28px',
            background: 'var(--accent-green)',
            color: 'white',
            opacity: (input.trim() || selectedSkill) ? 1 : 0.4
          }}
        >
          <Send className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
