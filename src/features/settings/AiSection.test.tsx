import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { setAiFetch } from '../../ai/client'
import { readAiConfig, saveAiConfig } from '../../ai/config'
import AiSection from './AiSection'

const ok = () =>
  new Response(JSON.stringify({ choices: [{ message: { content: '{"ok":true}' }, finish_reason: 'stop' }] }), { status: 200 })

let sent: string[]
function network(respond: () => Response) {
  sent = []
  setAiFetch(async (_u, init) => {
    sent.push(String((init!.headers as Record<string, string>).Authorization))
    return respond()
  })
}

beforeEach(() => localStorage.clear())
afterEach(() => setAiFetch())

describe('AiSection', () => {
  it('Hủy during the check keeps the working key even when the new one answers later', async () => {
    saveAiConfig({ providerId: 'groq', modelId: 'qwen/qwen3.8-27b', apiKey: 'gsk_old' })
    let release!: () => void
    setAiFetch(() => new Promise<Response>((r) => (release = () => r(ok()))))
    render(<AiSection />)
    await userEvent.click(screen.getByRole('button', { name: 'Đổi khóa' }))
    await userEvent.type(screen.getByLabelText('Khóa API Groq'), 'gsk_new')
    await userEvent.click(screen.getByRole('button', { name: 'Kiểm tra và lưu' }))
    await userEvent.click(screen.getByRole('button', { name: 'Hủy' }))
    await waitFor(() => expect(release).toBeTypeOf('function'))
    release()
    await new Promise((r) => setTimeout(r, 20))
    expect(readAiConfig()?.apiKey).toBe('gsk_old')
  })

  it('checks the key with one request and saves it only then; the key is not shown again', async () => {
    network(ok)
    render(<AiSection />)
    await userEvent.type(screen.getByLabelText('Khóa API Groq'), 'gsk_good')
    await userEvent.click(screen.getByRole('button', { name: 'Kiểm tra và lưu' }))
    expect(await screen.findByText(/Đã thiết lập trên thiết bị này/)).toBeInTheDocument()
    expect(sent).toEqual(['Bearer gsk_good'])
    expect(readAiConfig()).toEqual({ providerId: 'groq', modelId: 'qwen/qwen3.8-27b', apiKey: 'gsk_good' })
    expect(document.body.textContent).not.toContain('gsk_good')
  })

  it('a refused key shows why and saves nothing', async () => {
    network(() => new Response('{}', { status: 401 }))
    render(<AiSection />)
    await userEvent.type(screen.getByLabelText('Khóa API Groq'), 'gsk_bad')
    await userEvent.click(screen.getByRole('button', { name: 'Kiểm tra và lưu' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Khóa API không đúng hoặc đã bị thu hồi')
    expect(readAiConfig()).toBeNull()
  })

  it('a failed change keeps the working key; Xóa khóa forgets it', async () => {
    saveAiConfig({ providerId: 'groq', modelId: 'qwen/qwen3.8-27b', apiKey: 'gsk_old' })
    network(() => new Response('{}', { status: 429 }))
    render(<AiSection />)
    await userEvent.click(screen.getByRole('button', { name: 'Đổi khóa' }))
    await userEvent.type(screen.getByLabelText('Khóa API Groq'), 'gsk_new')
    await userEvent.click(screen.getByRole('button', { name: 'Kiểm tra và lưu' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Đang gửi quá nhanh')
    expect(readAiConfig()?.apiKey).toBe('gsk_old')
    await userEvent.click(screen.getByRole('button', { name: 'Hủy' }))
    await userEvent.click(screen.getByRole('button', { name: 'Xóa khóa' }))
    expect(readAiConfig()).toBeNull()
    expect(screen.getByLabelText('Khóa API Groq')).toBeInTheDocument()
  })
})
