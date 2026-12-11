;; zest-v2-strategy.clar  (Clarity 7)
;;
;; Supplies deposited sBTC into Zest's V2 sBTC vault, for the deployed
;; yield-router. The strategy holds the vault shares (zft) and records which
;; user each share belongs to, so one user's interest never reaches another.
;;
;; There is no owner: no function can move funds except a withdrawal through the
;; router, and the router address cannot be changed. Anything sent to this
;; contract directly is unrecoverable.

(impl-trait 'SP37FXV56C8S6TNYGVTB06TE9Y449638WG9VK71YB.yield-strategy-trait.yield-strategy-trait)
(use-trait sip-010-trait 'SP37FXV56C8S6TNYGVTB06TE9Y449638WG9VK71YB.sip-010-trait.sip-010-trait)

(define-constant ROUTER 'SP37FXV56C8S6TNYGVTB06TE9Y449638WG9VK71YB.yield-router)
(define-constant SBTC 'SM3VDXK3WZZSA84XXFKAFAF15NNZX32CTSG82JFQ4.sbtc-token)
(define-constant VAULT 'SP1A27KFY4XERQCCRCARCYD1CC5N7M6688BSYADJ7.v0-vault-sbtc)
(define-constant BPS u10000)

(define-constant ERR-NOT-ROUTER (err u900))
(define-constant ERR-NO-POSITION (err u901))
(define-constant ERR-NO-SHARES (err u902))

;; What each user has in the vault through this strategy: the sBTC they put in
;; and the shares it bought.
(define-map accounts principal { principal: uint, shares: uint })
(define-data-var total-principal uint u0)

;; The router has already moved `amount` sBTC here. tx-sender is still the user.
(define-public (deposit (amount uint))
  (let (
      (owner tx-sender)
      (held (get-account owner))
    )
    (asserts! (is-eq contract-caller ROUTER) ERR-NOT-ROUTER)
    (let (
        (shares (try! (as-contract? ((with-ft SBTC "sbtc-token" amount))
          (try! (contract-call? 'SP1A27KFY4XERQCCRCARCYD1CC5N7M6688BSYADJ7.v0-vault-sbtc
            deposit amount u1 current-contract)))))
      )
      (map-set accounts owner {
        principal: (+ (get principal held) amount),
        shares: (+ (get shares held) shares)
      })
      (var-set total-principal (+ (var-get total-principal) amount))
      (ok true)
    )
  )
)

;; Redeems the shares bought with `amount` of the user's principal and has the
;; vault pay the sBTC straight to them. Several positions of one user share an
;; average price; the last one takes every remaining share.
(define-public (withdraw
    (amount uint)
    (recipient principal)
    (entry-block uint)
    (apy-bps uint)
    (token <sip-010-trait>)
    (price-feed-bytes (optional (buff 8192)))
  )
  (let ((held (get-account recipient)))
    (asserts! (is-eq contract-caller ROUTER) ERR-NOT-ROUTER)
    (asserts! (and (> amount u0) (<= amount (get principal held))) ERR-NO-POSITION)
    (let (
        (shares (if (is-eq amount (get principal held))
          (get shares held)
          (/ (* (get shares held) amount) (get principal held))
        ))
      )
      (asserts! (> shares u0) ERR-NO-SHARES)
      (if (is-eq amount (get principal held))
        (map-delete accounts recipient)
        (map-set accounts recipient {
          principal: (- (get principal held) amount),
          shares: (- (get shares held) shares)
        })
      )
      (var-set total-principal (- (var-get total-principal) amount))
      (as-contract? ((with-ft VAULT "zft" shares))
        (try! (contract-call? 'SP1A27KFY4XERQCCRCARCYD1CC5N7M6688BSYADJ7.v0-vault-sbtc
          redeem shares u0 recipient)))
    )
  )
)

;; --- Read-only ---

(define-read-only (get-account (owner principal))
  (default-to { principal: u0, shares: u0 } (map-get? accounts owner))
)

;; What the user's shares are worth in sBTC now.
(define-read-only (get-account-value (owner principal))
  (unwrap-panic (contract-call? 'SP1A27KFY4XERQCCRCARCYD1CC5N7M6688BSYADJ7.v0-vault-sbtc
    convert-to-assets (get shares (get-account owner))))
)

(define-read-only (get-total-principal)
  (var-get total-principal)
)

;; Supply rate in basis points: borrow rate x utilization, less Zest's reserve fee.
(define-read-only (get-apy)
  (let (
      (rate (unwrap-panic (contract-call? 'SP1A27KFY4XERQCCRCARCYD1CC5N7M6688BSYADJ7.v0-vault-sbtc get-interest-rate)))
      (util (unwrap-panic (contract-call? 'SP1A27KFY4XERQCCRCARCYD1CC5N7M6688BSYADJ7.v0-vault-sbtc get-utilization)))
      (fee (unwrap-panic (contract-call? 'SP1A27KFY4XERQCCRCARCYD1CC5N7M6688BSYADJ7.v0-vault-sbtc get-fee-reserve)))
    )
    (ok (/ (* (/ (* rate util) BPS) (- BPS fee)) BPS))
  )
)

(define-read-only (get-tvl)
  (let (
      (shares (unwrap-panic (contract-call? 'SP1A27KFY4XERQCCRCARCYD1CC5N7M6688BSYADJ7.v0-vault-sbtc get-balance current-contract)))
    )
    (ok (unwrap-panic (contract-call? 'SP1A27KFY4XERQCCRCARCYD1CC5N7M6688BSYADJ7.v0-vault-sbtc convert-to-assets shares)))
  )
)
