'use client'

import Script from 'next/script'
import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'

type SDK = {
  init: (args: object) => void
  login: (callback: (result: {authResponse?: {code?: string}}) => void, args: object) => void
}

const appId = process.env.NEXT_PUBLIC_META_APP_ID
const configId = process.env.NEXT_PUBLIC_META_SIGNUP_CONFIG_ID
const sdk = () => (window as Window & { FB?: SDK }).FB

export function CoexistenceSignup() {
  const [ready, setReady] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const attempt = useRef<{code?: string, phone?: string, waba?: string, saving?: boolean} | null>(null)

  async function finish() {
    const data = attempt.current
    if (!data?.code || !data.phone || !data.waba || data.saving) return
    data.saving = true
    try {
      const response = await fetch('/api/whatsapp/config', {
        method: 'POST', headers: {'Content-Type':'application/json'},
        body: JSON.stringify({signup_code:data.code, phone_number_id:data.phone, waba_id:data.waba})
      })
      if (!response.ok) throw new Error((await response.json()).error)
      window.location.reload()
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Falha ao concluir o cadastro.')
    } finally {
      attempt.current = null
      setBusy(false)
    }
  }

  useEffect(() => {
    function receive(event: MessageEvent) {
      if (!['https://www.facebook.com','https://web.facebook.com'].includes(event.origin) || !attempt.current) return
      try {
        const session = typeof event.data === 'string' ? JSON.parse(event.data) : event.data
        if (session?.type !== 'WA_EMBEDDED_SIGNUP') return
        if (session.event === 'FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING' || session.event === 'FINISH') {
          attempt.current.phone = session.data?.phone_number_id
          attempt.current.waba = session.data?.waba_id
          void finish()
        }
      } catch { /* Ignore unrelated SDK messages. */ }
    }
    window.addEventListener('message', receive)
    return () => window.removeEventListener('message', receive)
  }, [])

  useEffect(() => {
    if (!busy) return
    const timer = window.setTimeout(() => {
      if (attempt.current?.saving) return
      attempt.current = null
      setBusy(false)
      setMessage('Cadastro interrompido. Tente novamente.')
    }, 300000)
    return () => window.clearTimeout(timer)
  }, [busy])

  function start() {
    const facebook = sdk()
    if (!facebook || attempt.current) return
    const current: {code?: string, phone?: string, waba?: string, saving?: boolean} = {}
    attempt.current = current
    setBusy(true)
    setMessage('')
    facebook.login(result => {
      if (attempt.current !== current) return
      if (result.authResponse?.code) {
        current.code = result.authResponse.code
        void finish()
      } else {
        attempt.current = null
        setBusy(false)
        setMessage('Autorização cancelada.')
      }
    }, {config_id: configId, response_type: 'code', override_default_response_type: true,
        extras: {featureType: 'whatsapp_business_app_onboarding', sessionInfoVersion: '3', setup: {}}})
  }

  return <section className="space-y-3 rounded-lg border p-4">
    <h3 className="font-semibold">Conectar o WhatsApp Business por QR Code</h3>
    <p className="text-sm text-muted-foreground">Continue atendendo pelo celular e receba mensagens no CRM.</p>
    {appId && configId ? <Script src="https://connect.facebook.net/pt_BR/sdk.js" onReady={() => {
      sdk()?.init({appId, version:'v23.0', xfbml:false})
      setReady(Boolean(sdk()))
    }} onError={() => setMessage('Falha ao carregar o cadastro da Meta. Recarregue esta página.')} /> : null}
    <Button type="button" disabled={!ready || busy} onClick={start}>{busy ? 'Aguardando a Meta…' : 'Conectar com a Meta'}</Button>
    <p role="status" className="text-sm">{message || (!appId || !configId ? 'O piloto aguarda a configuração do cadastro incorporado da Meta.' : '')}</p>
  </section>
}
