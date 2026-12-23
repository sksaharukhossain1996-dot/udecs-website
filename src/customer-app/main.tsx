import React from 'react';import{createRoot}from'react-dom/client';import{StoreProvider}from'../context/StoreContext';import{CustomerApp}from'./CustomerApp';import{AuthGate}from'./auth';import'../index.css';import'./app.css';import'./app-store-preview.css';import'../customer-surfaces-brand.css';import'./app-fk.css';
const fonts=document.createElement('link');fonts.rel='stylesheet';fonts.href='https://fonts.googleapis.com/css2?family=Poppins:wght@600;700;800&family=Inter:wght@400;500;600;700&display=swap';document.head.appendChild(fonts);
// Boss preview flag: the premium layer only shows with ?premium=1 until it is approved.
if(typeof location!=='undefined'&&location.search.indexOf('premium=1')>-1)document.documentElement.classList.add('premium-preview');
// UDECS store palette for the app. Approved by the owner and live by default; ?store=0 keeps the previous look for comparison.
if(typeof location==='undefined'||location.search.indexOf('store=0')===-1)document.documentElement.classList.add('store-preview');
createRoot(document.getElementById('root')!).render(<React.StrictMode><StoreProvider><AuthGate><CustomerApp/></AuthGate></StoreProvider></React.StrictMode>);
