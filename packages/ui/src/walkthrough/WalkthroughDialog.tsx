import { Dialog } from '@base-ui/react/dialog'
import { WalkthroughPlayer, type WalkthroughPlayerProps } from './WalkthroughPlayer'
import type { WalkthroughSpec } from './types'

export interface WalkthroughDialogProps
  extends Omit<WalkthroughPlayerProps, 'spec' | 'onClose'> {
  spec: WalkthroughSpec | null
  open: boolean
  onClose: () => void
  dialogClassName?: string
}

export function WalkthroughDialog({
  spec,
  open,
  onClose,
  dialogClassName = '',
  ...playerProps
}: WalkthroughDialogProps) {
  return (
    <Dialog.Root
      open={open && Boolean(spec)}
      onOpenChange={nextOpen => {
        if (!nextOpen) onClose()
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className="sx-ui-dialog-backdrop sx-wt-dialog-backdrop" />
        <Dialog.Popup
          className={['sx-wt-dialog-popup', dialogClassName].filter(Boolean).join(' ')}
          data-syntax-ui="walkthrough-dialog"
        >
          {spec && (
            <>
              <Dialog.Title className="sx-ui-sr-only">
                {spec.title ?? 'Guided walkthrough'}
              </Dialog.Title>
              <WalkthroughPlayer spec={spec} onClose={onClose} {...playerProps} />
            </>
          )}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
