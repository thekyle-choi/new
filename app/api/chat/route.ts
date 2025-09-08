import { type NextRequest, NextResponse } from "next/server"

const MISO_API_ENDPOINT = process.env.MISO_API_ENDPOINT || "https://api.miso.ai/ext/v1"

export async function POST(request: NextRequest) {
  try {
    const { query, conversation_id, files } = await request.json()

    if (!query) {
      return NextResponse.json({ message: "질문을 입력해주세요." }, { status: 400 })
    }

    const apiKey = process.env.MISO_API_KEY
    console.log("[v0] API Key exists:", !!apiKey)
    console.log("[v0] API Key length:", apiKey?.length || 0)
    console.log("[v0] API Key prefix:", apiKey?.substring(0, 10) + "..." || "undefined")

    if (!apiKey) {
      return NextResponse.json(
        { message: "MISO API 키가 설정되지 않았습니다. 환경변수를 확인해주세요." },
        { status: 500 },
      )
    }

    const requestBody = {
      inputs: {},
      query,
      mode: "streaming",
      conversation_id: conversation_id || "",
      user: "abc-123", // Updated user ID to match the example format
      files: files || [], // Added files array to match the exact API specification
    }

    console.log("[v0] Request body:", JSON.stringify(requestBody, null, 2))
    console.log("[v0] Making request to:", MISO_API_ENDPOINT)

    // MISO API 요청
    const misoResponse = await fetch(`${MISO_API_ENDPOINT}/chat`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(requestBody),
    })

    if (!misoResponse.ok) {
      const errorData = await misoResponse.text()
      let errorMessage = "서버 오류가 발생했습니다."

      console.log("[v0] MISO API Error Status:", misoResponse.status)
      console.log("[v0] MISO API Error Response:", errorData)

      // Check if response is HTML (likely a server error page)
      if (errorData.trim().startsWith("<")) {
        switch (misoResponse.status) {
          case 401:
            errorMessage = "API 키가 유효하지 않습니다. 환경변수를 확인해주세요."
            break
          case 403:
            errorMessage = "API 접근 권한이 없습니다."
            break
          case 404:
            errorMessage = "API 엔드포인트를 찾을 수 없습니다."
            break
          case 500:
            errorMessage = "MISO 서버에서 오류가 발생했습니다."
            break
          default:
            errorMessage = `서버 오류가 발생했습니다. (상태 코드: ${misoResponse.status})`
        }
      } else {
        // Try to parse JSON error response
        try {
          const parsedError = JSON.parse(errorData)
          switch (parsedError.code) {
            case "unauthorized":
              errorMessage = "API 키가 유효하지 않습니다. 올바른 MISO API 키를 환경변수에 설정해주세요."
              break
            case "invalid_param":
              errorMessage = "잘못된 파라미터입니다. 입력을 확인해주세요."
              break
            case "app_unavailable":
              errorMessage = "앱을 사용할 수 없습니다. 관리자에게 문의하세요."
              break
            case "provider_not_initialize":
              errorMessage = "모델 인증 정보가 설정되지 않았습니다."
              break
            case "provider_quota_exceeded":
              errorMessage = "사용 가능한 쿼터를 초과했습니다."
              break
            case "model_currently_not_support":
              errorMessage = "현재 모델을 사용할 수 없습니다."
              break
            case "completion_request_error":
              errorMessage = "텍스트 생성 요청에 실패했습니다."
              break
            default:
              errorMessage = parsedError.message || errorMessage
          }
        } catch (e) {
          console.error("[v0] Error parsing MISO API JSON error:", e)
          errorMessage = "API 응답을 처리할 수 없습니다."
        }
      }

      return NextResponse.json({ message: errorMessage }, { status: misoResponse.status })
    }

    console.log("[v0] MISO API request successful, setting up streaming...")

    // 스트리밍 응답 설정
    const headers = {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    }

    // 스트리밍 변환
    const encoder = new TextEncoder()
    const stream = new TransformStream()
    const writer = stream.writable.getWriter()

    // 백그라운드에서 MISO API 응답 처리
    ;(async () => {
      try {
        const reader = misoResponse.body?.getReader()
        const decoder = new TextDecoder()

        if (reader) {
          while (true) {
            const { done, value } = await reader.read()
            if (done) break

            const chunk = decoder.decode(value, { stream: true })
            await writer.write(encoder.encode(chunk))
          }
        }
      } catch (error) {
        console.error("스트리밍 처리 오류:", error)
        await writer.write(
          encoder.encode(
            `data: ${JSON.stringify({
              event: "error",
              message: "응답 처리 중 오류가 발생했습니다.",
            })}\n\n`,
          ),
        )
      } finally {
        await writer.close()
      }
    })()

    return new NextResponse(stream.readable, { headers })
  } catch (error) {
    console.error("API 라우트 오류:", error)
    return NextResponse.json({ message: "서버 내부 오류가 발생했습니다." }, { status: 500 })
  }
}
