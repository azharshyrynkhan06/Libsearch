'use client';
import { Eye, EyeOff } from 'lucide-react';
import { useState, type ComponentPropsWithRef } from 'react';
import type { T } from '@/locales';

export function PasswordField({t,...props}:ComponentPropsWithRef<'input'> & {t:T}) {
  const [visible,setVisible]=useState(false);
  const name=visible?t('Құпиясөзді жасыру','Скрыть пароль','Hide password'):t('Құпиясөзді көрсету','Показать пароль','Show password');
  return <span className="password-field">
    <input {...props} type={visible?'text':'password'}/>
    <button type="button" aria-label={name} title={name} onClick={()=>setVisible(!visible)}>
      {visible?<EyeOff size={19} aria-hidden="true"/>:<Eye size={19} aria-hidden="true"/>}
    </button>
  </span>;
}
