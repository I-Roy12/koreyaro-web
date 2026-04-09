import { MobileBackButton } from "@/components/mobile-back-button";
import { getPublicBusinessInfo } from "@/lib/legal/public-business-info";

const LAST_UPDATED = "2026-04-07";

export default function CommercialPage() {
  const businessInfo = getPublicBusinessInfo();
  const items = [
    ["事業者名", businessInfo.businessName ?? "未設定（公開前に確定予定）"],
    ["運営責任者", businessInfo.operatorName ?? "未設定（公開前に確定予定）"],
    ["所在地", businessInfo.address ?? "未設定（公開前に確定予定）"],
    ["電話番号", "請求があった場合に遅滞なく開示します"],
    ["メールアドレス", businessInfo.supportEmail ?? "support@koreyaro.app"],
    ["提供サービス", "運営が販売主体となる有料相談機能（AI相談 / アドバイザー相談 など）"],
    ["販売価格", "各相談サービス又は各相談プランの購入画面に税込価格で表示します"],
    ["商品代金以外に必要な費用", "インターネット接続料金、通信料金、利用環境の整備費用"],
    ["支払方法", "クレジットカードその他、購入画面に表示する方法"],
    ["支払時期", "購入申込時又は購入確定時に課金します"],
    ["提供時期", "AI相談は決済完了後速やかに利用可能、その他は決済完了後にセッション開始又は利用権を付与します"],
    ["キャンセル・返金", "デジタルサービスの性質上、原則として購入完了後のキャンセル又は返金はできません。ただし、法令上返金が必要な場合、サービス未提供、二重課金等の明らかな不具合がある場合は個別対応します。"],
    ["動作環境", "最新版の主要ブラウザ又は対応アプリ環境を推奨します"],
    ["特別条件", "追加料金、オプション料金、利用条件等は各購入画面に表示します"]
  ] as const;

  return (
    <main className="mx-auto max-w-4xl space-y-5">
      <section className="rounded-2xl bg-white p-6 shadow-card">
        <MobileBackButton fallbackHref="/legal" className="mb-4" />
        <h2 className="font-[var(--font-heading)] text-2xl font-semibold">特定商取引法に基づく表示</h2>
        <p className="mt-1 text-xs text-ink/60">最終更新日: {LAST_UPDATED}</p>
        <p className="mt-3 rounded-xl bg-paper px-4 py-3 text-sm leading-7 text-ink/75">
          この表示は、運営が販売主体となる有料相談機能を対象としています。利用者間で別途行われる業務委託、謝礼、報酬、売買その他の取引は対象外です。
        </p>

        <dl className="mt-5 divide-y divide-ink/10 overflow-hidden rounded-2xl border border-ink/10 bg-white">
          {items.map(([title, body]) => (
            <div key={title} className="grid gap-2 px-4 py-4 sm:grid-cols-[220px_1fr] sm:px-5">
              <dt className="text-sm font-semibold text-ink">{title}</dt>
              <dd className="text-sm leading-7 text-ink/80">{body}</dd>
            </div>
          ))}
        </dl>
      </section>
    </main>
  );
}
