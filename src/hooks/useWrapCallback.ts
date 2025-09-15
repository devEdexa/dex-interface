import { Currency, currencyEquals, ETHER, WETH } from '@im33357/uniswap-v2-sdk'
import { useMemo, useState } from 'react'
import { tryParseAmount } from '../state/swap/hooks'
import { useTransactionAdder, useIsTransactionPending } from '../state/transactions/hooks'
import { useCurrencyBalance } from '../state/wallet/hooks'
import { useActiveWeb3React } from './index'
import { useWETHContract } from './useContract'

export enum WrapType {
  NOT_APPLICABLE,
  WRAP,
  UNWRAP
}

const NOT_APPLICABLE = { wrapType: WrapType.NOT_APPLICABLE }
/**
 * Given the selected input and output currency, return a wrap callback
 * @param inputCurrency the selected input currency
 * @param outputCurrency the selected output currency
 * @param typedValue the user input value
 */
export default function useWrapCallback(
  inputCurrency: Currency | undefined,
  outputCurrency: Currency | undefined,
  typedValue: string | undefined
): { wrapType: WrapType; execute?: undefined | (() => Promise<void>); inputError?: string; isPending?: boolean } {
  const { chainId, account } = useActiveWeb3React()
  const wethContract = useWETHContract()
  const balance = useCurrencyBalance(account ?? undefined, inputCurrency)
  // we can always parse the amount typed as the input currency, since wrapping is 1:1
  const inputAmount = useMemo(() => tryParseAmount(typedValue, inputCurrency), [inputCurrency, typedValue])
  const addTransaction = useTransactionAdder()
  const [lastHash, setLastHash] = useState<string | undefined>()
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false)
  const txIsPending = useIsTransactionPending(lastHash)

  return useMemo(() => {
    if (!wethContract || !chainId || !inputCurrency || !outputCurrency) return NOT_APPLICABLE

    const sufficientBalance = inputAmount && balance && !balance.lessThan(inputAmount)

    if (inputCurrency === ETHER && currencyEquals(WETH[chainId], outputCurrency)) {
      return {
        wrapType: WrapType.WRAP,
        execute:
          sufficientBalance && inputAmount
            ? async () => {
                try {
                  setIsSubmitting(true)
                  const txResponse = await wethContract.deposit({ value: `0x${inputAmount.raw.toString(16)}` })
                  addTransaction(txResponse, { summary: `Wrap ${inputAmount.toSignificant(6)} ETH to WETH` })
                  setLastHash(txResponse.hash)
                } catch (error) {
                  console.error('Could not deposit', error)
                } finally {
                  setIsSubmitting(false)
                }
              }
            : undefined,
        inputError: sufficientBalance ? undefined : 'Insufficient ETH balance',
        isPending: isSubmitting || txIsPending
      }
    } else if (currencyEquals(WETH[chainId], inputCurrency) && outputCurrency === ETHER) {
      return {
        wrapType: WrapType.UNWRAP,
        execute:
          sufficientBalance && inputAmount
            ? async () => {
                try {
                  setIsSubmitting(true)
                  const txResponse = await wethContract.withdraw(`0x${inputAmount.raw.toString(16)}`)
                  addTransaction(txResponse, { summary: `Unwrap ${inputAmount.toSignificant(6)} WETH to ETH` })
                  setLastHash(txResponse.hash)
                } catch (error) {
                  console.error('Could not withdraw', error)
                } finally {
                  setIsSubmitting(false)
                }
              }
            : undefined,
        inputError: sufficientBalance ? undefined : 'Insufficient WETH balance',
        isPending: isSubmitting || txIsPending
      }
    } else {
      return NOT_APPLICABLE
    }
  }, [wethContract, chainId, inputCurrency, outputCurrency, inputAmount, balance, addTransaction, isSubmitting, txIsPending])
}
