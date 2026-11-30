import { useId, useState } from 'react';
import { Copy, Send } from 'lucide-react';
import { Button } from '../ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '../ui/dialog';
import { Input } from '../ui/input';
import { Label } from '../ui/label';

export function TelegramNotifications({ queryId }: { queryId: string }) {
  const inputId = useId();
  const [copyStatus, setCopyStatus] = useState('');
  const username = import.meta.env.VITE_TELEGRAM_BOT_USERNAME?.trim().replace(/^@/, '') ?? '';

  if (!/^[a-z0-9_]{5,32}$/i.test(username)) return null;

  async function copyQueryId() {
    try {
      await navigator.clipboard.writeText(queryId);
      setCopyStatus('UUID скопирован.');
    } catch {
      const input = document.getElementById(inputId);
      if (input instanceof HTMLInputElement) {
        input.focus();
        input.select();
      }
      setCopyStatus('Скопируйте выделенный UUID.');
    }
  }

  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button type="button" variant="outline">
          <Send aria-hidden="true" />
          Получить уведомление в Telegram
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Уведомление в Telegram</DialogTitle>
          <DialogDescription>
            Откройте чат и отправьте готовый UUID. При первом входе нажмите «Старт» в Telegram и
            отправьте UUID вручную.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <Label htmlFor={inputId}>UUID поиска</Label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Input
              id={inputId}
              value={queryId}
              readOnly
              className="font-mono"
              onFocus={(event) => event.currentTarget.select()}
            />
            <Button type="button" variant="outline" onClick={copyQueryId}>
              <Copy aria-hidden="true" />
              Скопировать UUID
            </Button>
          </div>
          <p role="status" className="min-h-5 text-sm text-muted-foreground">
            {copyStatus}
          </p>
        </div>
        <DialogFooter>
          <Button asChild>
            <a
              href={`https://t.me/${username}?text=${encodeURIComponent(queryId)}`}
              target="_blank"
              rel="noreferrer"
            >
              Открыть бота в Telegram
            </a>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
