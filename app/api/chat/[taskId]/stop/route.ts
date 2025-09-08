import { type NextRequest, NextResponse } from "next/server"

export async function POST(
  request: NextRequest,
  { params }: { params: { taskId: string } }
) {
  try {
    const { user } = await request.json()
    
    if (!user) {
      return NextResponse.json({ message: "사용자 정보가 필요합니다." }, { status: 400 })
    }

    const apiKey = process.env.MISO_API_KEY
    const endpoint = process.env.MISO_API_ENDPOINT || "https://api.miso.ai/ext/v1"

    if (!apiKey) {
      return NextResponse.json(
        { message: "MISO API 키가 설정되지 않았습니다." },
        { status: 500 }
      )
    }

    // MISO API로 중지 요청
    const response = await fetch(`${endpoint}/chat/${params.taskId}/stop`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ user }),
    })

    if (!response.ok) {
      const errorData = await response.text()
      console.error("Stop API error:", errorData)
      return NextResponse.json(
        { message: "응답 중지에 실패했습니다." },
        { status: response.status }
      )
    }

    const data = await response.json()
    return NextResponse.json(data)
  } catch (error) {
    console.error("응답 중지 오류:", error)
    return NextResponse.json(
      { message: "응답 중지 중 오류가 발생했습니다." },
      { status: 500 }
    )
  }
}