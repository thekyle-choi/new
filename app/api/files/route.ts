import { type NextRequest, NextResponse } from "next/server"

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData()
    const file = formData.get("file") as File
    const user = formData.get("user") as string

    if (!file) {
      return NextResponse.json({ message: "파일이 제공되지 않았습니다." }, { status: 400 })
    }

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

    // 파일 형식 검증
    const allowedTypes = ["image/png", "image/jpeg", "image/jpg", "image/webp", "image/gif"]
    if (!allowedTypes.includes(file.type)) {
      return NextResponse.json(
        { message: "지원하지 않는 파일 형식입니다. PNG, JPEG, WebP, GIF만 가능합니다." },
        { status: 415 }
      )
    }

    // FormData 생성
    const uploadFormData = new FormData()
    uploadFormData.append("file", file)
    uploadFormData.append("user", user)

    // MISO API로 파일 업로드
    const uploadResponse = await fetch(`${endpoint}/files/upload`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
      body: uploadFormData,
    })

    if (!uploadResponse.ok) {
      const errorData = await uploadResponse.text()
      let errorMessage = "파일 업로드 실패"

      try {
        const parsedError = JSON.parse(errorData)
        switch (parsedError.code) {
          case "no_file_uploaded":
            errorMessage = "파일이 제공되지 않았습니다."
            break
          case "too_many_files":
            errorMessage = "한 번에 하나의 파일만 업로드할 수 있습니다."
            break
          case "unsupported_file_type":
            errorMessage = "지원하지 않는 파일 형식입니다."
            break
          case "file_too_large":
            errorMessage = "파일이 너무 큽니다."
            break
          default:
            errorMessage = parsedError.message || errorMessage
        }
      } catch (e) {
        console.error("Error parsing upload error:", e)
      }

      return NextResponse.json({ message: errorMessage }, { status: uploadResponse.status })
    }

    const fileData = await uploadResponse.json()
    return NextResponse.json(fileData)
  } catch (error) {
    console.error("파일 업로드 오류:", error)
    return NextResponse.json(
      { message: "파일 업로드 중 오류가 발생했습니다." },
      { status: 500 }
    )
  }
}