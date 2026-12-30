import type { ButtonHTMLAttributes, Ref } from 'react'
import { Link, type LinkProps } from 'react-router-dom'

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'known' | 'unknown'

function buttonClass(variant: ButtonVariant, extra?: string): string {
  return ['btn', `btn-${variant}`, extra].filter(Boolean).join(' ')
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  ref?: Ref<HTMLButtonElement>
}

export default function Button({ variant = 'secondary', className, type = 'button', ...rest }: ButtonProps) {
  return <button type={type} className={buttonClass(variant, className)} {...rest} />
}

interface LinkButtonProps extends LinkProps {
  variant?: ButtonVariant
}

/** A router link that looks like a button (navigation, not an action). */
export function LinkButton({ variant = 'secondary', className, ...rest }: LinkButtonProps) {
  return <Link className={buttonClass(variant, className)} {...rest} />
}
