import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import {Link,useLocation} from 'react-router-dom';
import {useAuthStore} from '@/store/authStore';
import {planAssistantApi,type ServiceAccess,type ServiceAction} from '@/services/api/apiClient';

interface Message {
  id: string;
  sender: 'user' | 'ai';
  text: string;
  timestamp: Date;
  actions?:ServiceAction[];
}

// Custom vector Robot logo component
function RobotIcon({ className = 'h-5 w-5' }: { className?: string }) {
  return (
    <svg
      className={className}
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {/* Head Box */}
      <rect x="5" y="8" width="14" height="12" rx="3" />
      {/* Eyes */}
      <circle cx="9" cy="13" r="1.2" fill="currentColor" />
      <circle cx="15" cy="13" r="1.2" fill="currentColor" />
      {/* Mouth */}
      <path d="M9 17h6" />
      {/* Antenna */}
      <path d="M12 5V2" />
      <circle cx="12" cy="2" r="1" fill="currentColor" />
      {/* Ears */}
      <path d="M5 13H3m18 0h-2" />
    </svg>
  );
}

export function AIChatbox() {
  const user=useAuthStore(s=>s.user), role=useAuthStore(s=>s.profile?.role);
  const signedIn=!!user&&role?.toUpperCase()!=='ADMIN',userKey=signedIn?user!.id:'guest';
  const route=useLocation();
  const [isOpen,setIsOpen]=useState(false);
  const welcome=():Message=>({id:'welcome',sender:'ai',text:'Hi! I’m your ApplyOne assistant. Ask about your saved profile, resume, plan limits, saved jobs, application results, or compare plans.',timestamp:new Date()});
  const [messages,setMessages]=useState<Message[]>(()=>[welcome()]);
  const [inputValue,setInputValue]=useState('');
  const [isTyping,setIsTyping]=useState(false);
  const [access,setAccess]=useState<ServiceAccess|null>(null);
  const [accessError,setAccessError]=useState(false);
  const [aiActive,setAiActive]=useState(false);
  const messagesEndRef=useRef<HTMLDivElement|null>(null),generation=useRef(0),inflight=useRef(false);
  useEffect(()=>{generation.current++;inflight.current=false;setMessages([welcome()]);setAccess(null);setInputValue('');setIsTyping(false);setAccessError(false);setAiActive(false);},[userKey]);
  useEffect(()=>{
    if(!isOpen)return;
    const g=generation.current;setAccessError(false);
    planAssistantApi.access(signedIn).then(value=>{if(g===generation.current)setAccess(value);}).catch(()=>{if(g===generation.current){setAccess(null);setAccessError(true);}});
  },[isOpen,userKey,signedIn,route.pathname]);
  useEffect(()=>{if(isOpen)messagesEndRef.current?.scrollIntoView({behavior:'smooth'});},[messages,isOpen,isTyping]);
  const send=async(value:string)=>{
    const content=value.trim().slice(0,1200);if(!content||inflight.current)return;
    const g=generation.current;inflight.current=true;setIsTyping(true);setInputValue('');
    const history=messages.filter(m=>m.id!=='welcome'&&!m.id.startsWith('error-')).slice(-6).map(m=>({role:(m.sender==='user'?'user':'assistant') as 'user'|'assistant',content:m.text.slice(0,600)}));
    setMessages(prev=>[...prev,{id:'user-'+Date.now(),sender:'user',text:content,timestamp:new Date()}]);
    try {
      const reply=await planAssistantApi.reply(signedIn,content,history);
      if(g!==generation.current)return;
      setAiActive(reply.aiPowered===true);
      setMessages(prev=>[...prev,{id:'assistant-'+Date.now(),sender:'ai',text:reply.content,actions:reply.actions,timestamp:new Date()}]);
      const refreshed=await planAssistantApi.access(signedIn).catch(()=>null);
      if(g===generation.current)setAccess(refreshed);
    }catch{
      if(g===generation.current)setMessages(prev=>[...prev,{id:'error-'+Date.now(),sender:'ai',text:'I could not verify the current service information. Please try again. No action or application was submitted.',timestamp:new Date()}]);
    }finally{if(g===generation.current){inflight.current=false;setIsTyping(false);}}
  };
  const handleSend=(e:React.FormEvent)=>{e.preventDefault();void send(inputValue);};
  if(role?.toUpperCase()==='ADMIN'||/^\/(portal-access|admin)(?:\/|$)/.test(route.pathname))return null;

  return (
    <div className="fixed bottom-6 right-6 z-50 text-left">
      
      {/* Floating Trigger Badge Button with Robot Icon */}
      <motion.button
        onClick={() => setIsOpen(!isOpen)}
        whileHover={{ scale: 1.08 }}
        whileTap={{ scale: 0.95 }}
        className="h-14 w-14 rounded-full bg-gradient-to-tr from-blue-600 to-cyan-600 flex items-center justify-center text-white shadow-2xl cursor-pointer relative focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2 dark:focus:ring-offset-bg-dark"
        aria-label="Toggle AI Assistant"
      >
        {isOpen ? (
          <span className="text-xl font-bold">✕</span>
        ) : (
          <div className="relative">
            <RobotIcon className="h-6.5 w-6.5 text-white" />
            <span className="absolute -top-1 -right-1 flex h-3 w-3">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-sky-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-3 w-3 bg-sky-500"></span>
            </span>
          </div>
        )}
      </motion.button>

      {/* Floating Chat Container Panel */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: 30, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 30, scale: 0.9 }}
            transition={{ type: 'spring', stiffness: 260, damping: 20 }}
            className="absolute bottom-18 right-0 w-[min(340px,calc(100vw-3rem))] sm:w-[380px] h-[min(560px,75vh)] flex"
          >
            <Card className="flex flex-col h-full w-full border border-border-light dark:border-border-dark bg-white dark:bg-card-dark shadow-2xl rounded-2xl overflow-hidden">
              
              {/* Chat Window Header with Robot Icon */}
              <div className="p-4 bg-gradient-to-r from-blue-600 to-cyan-600 text-white flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="h-7 w-7 rounded-lg bg-white/10 flex items-center justify-center text-white">
                    <RobotIcon className="h-4.5 w-4.5" />
                  </div>
                  <div className="text-left">
                    <h3 className="font-bold text-sm">ApplyOne Assistant</h3>
                    <span className="text-[10px] text-blue-100 flex items-center gap-1.5">
                      <span className="h-1.5 w-1.5 rounded-full bg-blue-200" />
                      {access?.plan||(accessError?"Access unverified":signedIn?"Checking plan":"Guest")} {access?.paid&&access.billingPeriod==="DAY"?" · 24-hour pass":""}{aiActive?" · Groq AI":""}
                    </span>
                  </div>
                </div>
                <button
                  onClick={() => setIsOpen(false)}
                  className="text-white/80 hover:text-white text-sm font-bold p-1"
                >
                  ✕
                </button>
              </div>

              <div className="px-3 py-2 border-b text-xs space-y-2">
                {access?.limits&&<p>{access.limits.matches} matches / {access.limits.matchPeriod} · {access.limits.attempts} attempts / {access.limits.attemptPeriod}</p>}
                <div className="flex flex-wrap gap-1.5">{[signedIn?'My profile summary':'What can I use?', 'Compare plans', signedIn?'My results':'Find jobs',signedIn?'Automation status':'How does automation work?'].map(q=><button key={q} type="button" disabled={isTyping} onClick={()=>void send(q)} className="text-primary border rounded-lg px-2 py-1 text-[11px]">{q}</button>)}</div>
              </div>
              {/* Chat Messages Feed with Avatars */}
              <div className="flex-1 overflow-y-auto p-4 space-y-3.5 bg-slate-50/50 dark:bg-bg-dark/40">
                {messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex items-end gap-2 ${msg.sender === 'user' ? 'justify-end' : 'justify-start'}`}
                  >
                    {msg.sender === 'ai' && (
                      <div className="h-8 w-8 rounded-full bg-slate-100 dark:bg-slate-800 border border-border-light dark:border-border-dark flex items-center justify-center flex-shrink-0 text-primary dark:text-blue-400">
                        <RobotIcon className="h-4.5 w-4.5" />
                      </div>
                    )}
                    <div
                      className={`max-w-[78%] rounded-2xl p-3.5 text-xs leading-relaxed shadow-sm ${
                        msg.sender === 'user'
                          ? 'bg-blue-600 text-white rounded-br-none'
                          : 'bg-white dark:bg-slate-800 text-text-primary-light dark:text-text-primary-dark border border-border-light dark:border-border-dark/60 rounded-bl-none'
                      }`}
                    >
                      <p className="whitespace-pre-wrap break-words">{msg.text}</p>{msg.actions&&msg.actions.length>0&&<div className="flex flex-col gap-1 mt-2">{msg.actions.map(action=><Link key={action.key} to={action.path} onClick={()=>setIsOpen(false)} className="text-primary underline font-semibold">{action.label} →</Link>)}</div>}
                    </div>
                  </div>
                ))}
                
                {/* Typing Indicator with Avatar */}
                {isTyping && (
                  <div className="flex items-end gap-2 justify-start">
                    <div className="h-8 w-8 rounded-full bg-slate-100 dark:bg-slate-800 border border-border-light dark:border-border-dark flex items-center justify-center flex-shrink-0 text-primary dark:text-blue-400">
                      <RobotIcon className="h-4.5 w-4.5" />
                    </div>
                    <div className="bg-white dark:bg-slate-800 border border-border-light dark:border-border-dark/60 rounded-2xl rounded-bl-none p-3.5 text-xs flex items-center gap-1">
                      <span className="h-1.5 w-1.5 rounded-full bg-slate-400 animate-bounce" style={{ animationDelay: '0ms' }} />
                      <span className="h-1.5 w-1.5 rounded-full bg-slate-400 animate-bounce" style={{ animationDelay: '150ms' }} />
                      <span className="h-1.5 w-1.5 rounded-full bg-slate-400 animate-bounce" style={{ animationDelay: '300ms' }} />
                    </div>
                  </div>
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Chat Input form Panel */}
              <form
                onSubmit={handleSend}
                className="p-3 border-t border-border-light dark:border-border-dark bg-white dark:bg-card-dark flex items-center gap-2"
              >
                <input
                  type="text"
                  value={inputValue}
                  onChange={(e) => setInputValue(e.target.value)}
                  placeholder="Ask about your plan or jobs..." maxLength={1200}
                  className="flex-1 min-w-0 h-9 px-3.5 border border-border-light dark:border-border-dark/80 bg-slate-50 dark:bg-bg-dark/40 text-xs rounded-xl focus:outline-none focus:ring-1 focus:ring-primary dark:focus:ring-blue-500 text-text-primary-light dark:text-text-primary-dark"
                />
                <Button
                  type="submit"
                  variant="primary"
                  className="h-9 px-3.5 rounded-xl text-xs font-semibold shrink-0"
                  disabled={!inputValue.trim()||isTyping}
                >
                  Send
                </Button>
              </form>

            </Card>
          </motion.div>
        )}
      </AnimatePresence>

    </div>
  );
}
