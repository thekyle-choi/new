"use client"

import type React from "react"
import { useState, useRef, useEffect } from "react"
import { Button } from "@/components/ui/button"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Send, Bot, User, Loader2, Paperclip, X, StopCircle, Sparkles } from "lucide-react"
import { cn } from "@/lib/utils"
import Image from "next/image"
import { MarkdownRenderer } from "./markdown-renderer"
import { motion, AnimatePresence } from "framer-motion"

interface Message {
  id: string
  content: string
  role: "user" | "assistant"
  timestamp: Date
  images?: string[]
}

interface FileUpload {
  id: string
  url: string
  type: string
  name: string
}

export function MisoChatbot() {
  const [messages, setMessages] = useState<Message[]>([])
  const [input, setInput] = useState("")
  const [isLoading, setIsLoading] = useState(false)
  const [conversationId, setConversationId] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [attachedFiles, setAttachedFiles] = useState<FileUpload[]>([])
  const [uploading, setUploading] = useState(false)
  const [taskId, setTaskId] = useState<string | null>(null)
  
  const scrollAreaRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const abortControllerRef = useRef<AbortController | null>(null)

  // Auto-scroll to bottom when new messages arrive
  useEffect(() => {
    if (scrollAreaRef.current) {
      const scrollContainer = scrollAreaRef.current.querySelector("[data-radix-scroll-area-viewport]")
      if (scrollContainer) {
        scrollContainer.scrollTop = scrollContainer.scrollHeight
      }
    }
  }, [messages])

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files
    if (!files || files.length === 0) return

    const file = files[0]
    setUploading(true)
    setError(null)

    try {
      // File size validation (10MB limit)
      if (file.size > 10 * 1024 * 1024) {
        throw new Error("파일 크기는 10MB 이하여야 합니다.")
      }

      // File type validation
      if (!file.type.startsWith("image/")) {
        throw new Error("이미지 파일만 업로드 가능합니다.")
      }

      const formData = new FormData()
      formData.append("file", file)
      formData.append("user", "abc-123")

      const response = await fetch("/api/files", {
        method: "POST",
        body: formData,
      })

      if (!response.ok) {
        const errorData = await response.json()
        throw new Error(errorData.message || "파일 업로드에 실패했습니다.")
      }

      const fileData = await response.json()
      
      // Create preview URL for local display
      const previewUrl = URL.createObjectURL(file)
      
      setAttachedFiles(prev => [...prev, {
        id: fileData.id,
        url: previewUrl,
        type: file.type,
        name: file.name
      }])
    } catch (error) {
      console.error("파일 업로드 오류:", error)
      setError(error instanceof Error ? error.message : "파일 업로드에 실패했습니다.")
    } finally {
      setUploading(false)
      if (fileInputRef.current) {
        fileInputRef.current.value = ""
      }
    }
  }

  const removeFile = (fileId: string) => {
    setAttachedFiles(prev => prev.filter(f => f.id !== fileId))
  }

  const stopGeneration = async () => {
    if (!taskId) return

    try {
      const response = await fetch(`/api/chat/${taskId}/stop`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ user: "abc-123" }),
      })

      if (!response.ok) {
        throw new Error("응답 중지에 실패했습니다.")
      }

      // Abort the current stream
      if (abortControllerRef.current) {
        abortControllerRef.current.abort()
      }

      setIsLoading(false)
      setTaskId(null)
    } catch (error) {
      console.error("응답 중지 오류:", error)
    }
  }

  const sendMessage = async () => {
    if ((!input.trim() && attachedFiles.length === 0) || isLoading) return

    const userMessage: Message = {
      id: Date.now().toString(),
      content: input.trim(),
      role: "user",
      timestamp: new Date(),
      images: attachedFiles.map(f => f.url),
    }

    setMessages((prev) => [...prev, userMessage])
    setInput("")
    const currentFiles = [...attachedFiles]
    setAttachedFiles([])
    setIsLoading(true)
    setError(null)

    // Add assistant message placeholder
    const assistantMessageId = (Date.now() + 1).toString()
    const assistantMessage: Message = {
      id: assistantMessageId,
      content: "",
      role: "assistant",
      timestamp: new Date(),
    }
    setMessages((prev) => [...prev, assistantMessage])

    try {
      // Create abort controller for this request
      abortControllerRef.current = new AbortController()

      // Prepare files array for API
      const apiFiles = currentFiles.map(file => ({
        type: "image",
        transfer_method: "local_file" as const,
        upload_file_id: file.id,
      }))

      const response = await fetch("/api/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          query: userMessage.content || "사진을 확인해주세요.",
          conversation_id: conversationId,
          files: apiFiles,
        }),
        signal: abortControllerRef.current.signal,
      })

      if (!response.ok) {
        const errorData = await response.json()
        throw new Error(errorData.message || "요청 처리 중 오류가 발생했습니다.")
      }

      const reader = response.body?.getReader()
      const decoder = new TextDecoder()
      let currentContent = ""

      if (reader) {
        while (true) {
          const { done, value } = await reader.read()
          if (done) break

          const chunk = decoder.decode(value, { stream: true })
          const lines = chunk.split("\n")

          for (const line of lines) {
            if (line.startsWith("data:")) {
              try {
                const jsonStr = line.slice(5).trim()
                if (jsonStr === "[DONE]") continue

                const data = JSON.parse(jsonStr)

                if (data.task_id) {
                  setTaskId(data.task_id)
                }

                if (data.event === "agent_message" && data.answer) {
                  currentContent += data.answer
                  setMessages((prev) =>
                    prev.map((msg) => (msg.id === assistantMessageId ? { ...msg, content: currentContent } : msg)),
                  )
                }

                if (data.conversation_id && !conversationId) {
                  setConversationId(data.conversation_id)
                }
              } catch (e) {
                if (e instanceof Error && e.name !== 'AbortError') {
                  console.error("JSON 파싱 오류:", e)
                }
              }
            }
          }
        }
      }
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        console.log("요청이 중단되었습니다.")
      } else {
        console.error("채팅 오류:", error)
        setError(error instanceof Error ? error.message : "알 수 없는 오류가 발생했습니다.")
        // Remove the empty assistant message on error
        setMessages((prev) => prev.filter((msg) => msg.id !== assistantMessageId))
      }
    } finally {
      setIsLoading(false)
      setTaskId(null)
      abortControllerRef.current = null
      
      // Clean up object URLs
      currentFiles.forEach(file => {
        if (file.url.startsWith('blob:')) {
          URL.revokeObjectURL(file.url)
        }
      })
    }
  }

  const handleKeyPress = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault()
      sendMessage()
    }
  }

  const handleInputChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setInput(e.target.value)
    // Auto-resize textarea
    if (inputRef.current) {
      inputRef.current.style.height = "auto"
      inputRef.current.style.height = inputRef.current.scrollHeight + "px"
    }
  }

  return (
    <div className="flex items-stretch justify-center p-3 sm:p-4">
      <div className="w-full max-w-4xl flex min-h-[60vh] sm:min-h-[70vh] md:min-h-[72vh] lg:min-h-[74vh] xl:min-h-[76vh] max-h-[calc(100svh-9rem)] sm:max-h-[calc(100svh-10rem)] flex-col bg-card rounded-2xl shadow-sm overflow-hidden border">
        {/* Header */}
        <header className="px-4 sm:px-6 py-4 sm:py-5 border-b">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-4">
              <div className="relative hidden sm:block">
                <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-2xl bg-gradient-to-br from-blue-500 to-purple-600 flex items-center justify-center shadow-lg">
                  <Sparkles className="w-5 h-5 sm:w-6 sm:h-6 text-white" />
                </div>
                <div className="absolute -bottom-1 -right-1 w-3.5 h-3.5 sm:w-4 sm:h-4 bg-green-500 rounded-full border-2 border-white"></div>
              </div>
              <div>
                <h1 className="text-base sm:text-xl font-semibold tracking-tight">MISO AI Assistant</h1>
                <p className="text-xs sm:text-sm text-muted-foreground font-light">항상 도움을 드릴 준비가 되어있어요</p>
              </div>
            </div>
            {conversationId && (
              <div className="hidden sm:block text-xs text-muted-foreground font-mono">
                ID: {conversationId.slice(0, 8)}...
              </div>
            )}
          </div>
        </header>

        {/* Messages Area */}
        <ScrollArea ref={scrollAreaRef} className="flex-1 min-h-0">
          <div className="px-4 sm:px-6 py-4 sm:py-6">
            <AnimatePresence>
              {messages.length === 0 && (
                <motion.div
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -20 }}
                  transition={{ duration: 0.3 }}
                  className="text-center py-12 sm:py-20"
                >
                  <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-3xl bg-gradient-to-br from-blue-50 to-purple-50 mx-auto mb-6 flex items-center justify-center">
                    <Bot className="w-10 h-10 sm:w-12 sm:h-12 text-blue-600" />
                  </div>
                  <h2 className="text-xl sm:text-2xl font-medium mb-3">안녕하세요! 👋</h2>
                  <p className="text-muted-foreground max-w-sm mx-auto">
                    무엇을 도와드릴까요? 질문이나 요청사항을 자유롭게 말씀해주세요.
                  </p>
                </motion.div>
              )}
            </AnimatePresence>

            {messages.map((message, index) => (
              <motion.div
                key={message.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3, delay: index * 0.05 }}
                className={cn(
                  "flex gap-4 mb-8",
                  message.role === "user" ? "justify-end" : "justify-start"
                )}
              >
                {message.role === "assistant" && (
                  <div className="flex-shrink-0">
                    <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-blue-500 to-purple-600 flex items-center justify-center shadow-md">
                      <Bot className="w-5 h-5 text-white" />
                    </div>
                  </div>
                )}

                <div className={cn(
                  "max-w-[85%] sm:max-w-[70%] space-y-3",
                  message.role === "user" ? "items-end" : ""
                )}>
                  {/* Images */}
                  {message.images && message.images.length > 0 && (
                    <div className="flex flex-wrap gap-3">
                      {message.images.map((imgUrl, index) => (
                        <motion.div
                          key={index}
                          initial={{ scale: 0.8, opacity: 0 }}
                          animate={{ scale: 1, opacity: 1 }}
                          transition={{ duration: 0.2 }}
                          className="relative rounded-xl overflow-hidden shadow-md"
                        >
                          <Image
                            src={imgUrl} 
                            alt={`첨부 이미지 ${index + 1}`}
                            width={220}
                            height={160}
                            className="object-cover max-w-[42vw] sm:max-w-none"
                            unoptimized
                          />
                        </motion.div>
                      ))}
                    </div>
                  )}

                  {/* Message Content */}
                  {(message.content || (message.role === "assistant" && isLoading)) && (
                    <div
                      className={cn(
                        "rounded-2xl px-4 sm:px-5 py-3",
                        message.role === "user"
                          ? "bg-gray-900 text-white"
                          : "bg-gray-50 text-gray-900 border border-gray-100"
                      )}
                    >
                      {message.role === "assistant" ? (
                        <>
                          {message.content ? (
                            <MarkdownRenderer content={message.content} />
                          ) : isLoading ? (
                            <div className="flex items-center gap-3">
                              <Loader2 className="w-4 h-4 animate-spin text-gray-500" />
                              <span className="text-gray-500">AI가 생각하고 있어요...</span>
                            </div>
                          ) : null}
                        </>
                      ) : (
                        <p className="text-[14px] sm:text-[15px] leading-relaxed whitespace-pre-wrap">
                          {message.content}
                        </p>
                      )}
                    </div>
                  )}

                  {/* Timestamp */}
                  <div className={cn(
                    "text-[11px] sm:text-xs text-gray-400",
                    message.role === "user" ? "text-right" : ""
                  )}>
                    {new Date(message.timestamp).toLocaleTimeString('ko-KR', {
                      hour: '2-digit',
                      minute: '2-digit'
                    })}
                  </div>
                </div>

                {message.role === "user" && (
                  <div className="flex-shrink-0">
                    <div className="w-10 h-10 rounded-2xl bg-gray-900 flex items-center justify-center shadow-md">
                      <User className="w-5 h-5 text-white" />
                    </div>
                  </div>
                )}
              </motion.div>
            ))}
          </div>
        </ScrollArea>

        {/* Error Message */}
        <AnimatePresence>
          {error && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 10 }}
              className="mx-4 sm:mx-6 mb-3 sm:mb-4"
            >
              <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 flex items-center justify-between">
                <p className="text-sm text-red-700">{error}</p>
                <button
                  onClick={() => setError(null)}
                  className="text-red-400 hover:text-red-600"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Attached Files Preview */}
        <AnimatePresence>
          {attachedFiles.length > 0 && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              className="px-4 sm:px-6 py-3 sm:py-4 border-t border-gray-100 bg-gray-50"
            >
              <div className="flex flex-wrap gap-2.5 sm:gap-3">
                {attachedFiles.map(file => (
                  <motion.div
                    key={file.id}
                    initial={{ scale: 0.8, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    exit={{ scale: 0.8, opacity: 0 }}
                    className="relative group"
                  >
                    <div className="relative rounded-xl overflow-hidden border-2 border-gray-200 group-hover:border-gray-300 transition-all shadow-sm">
                      <Image 
                        src={file.url} 
                        alt={file.name}
                        width={96}
                        height={96}
                        className="object-cover max-w-[30vw] sm:max-w-none"
                        unoptimized
                      />
                      <button
                        onClick={() => removeFile(file.id)}
                        className="absolute top-2 right-2 bg-black/60 hover:bg-black/80 rounded-full p-1.5 transition-all opacity-0 group-hover:opacity-100"
                        disabled={isLoading}
                      >
                        <X className="w-3 h-3 text-white" />
                      </button>
                    </div>
                  </motion.div>
                ))}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Input Area */}
        <div className="border-t border-gray-100 px-4 sm:px-6 py-3 sm:py-4 bg-white">
          <div className="flex items-end gap-2.5 sm:gap-3">
            <div className="flex-1 relative">
              <textarea
                ref={inputRef}
                value={input}
                onChange={handleInputChange}
                onKeyDown={handleKeyPress}
                placeholder={attachedFiles.length > 0 ? "이미지에 대해 설명해주세요..." : "메시지를 입력하세요..."}
                disabled={isLoading || uploading}
                rows={1}
                className="w-full px-3 sm:px-4 py-3 pr-11 sm:pr-12 text-[15px] border border-gray-200 rounded-xl resize-none focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all placeholder-gray-400 max-h-40"
                style={{ minHeight: "44px" }}
              />
              
              {/* File attachment button */}
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleFileSelect}
                className="hidden"
              />
              
              <button
                onClick={() => fileInputRef.current?.click()}
                disabled={isLoading || uploading}
                className="absolute right-2.5 sm:right-3 bottom-2.5 sm:bottom-3 text-gray-400 hover:text-gray-600 transition-colors disabled:opacity-50"
              >
                {uploading ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  <Paperclip className="w-5 h-5" />
                )}
              </button>
            </div>
            
            {isLoading ? (
              <Button 
                onClick={stopGeneration}
                size="icon" 
                className="rounded-xl h-11 w-11 sm:h-12 sm:w-12 bg-red-500 hover:bg-red-600 shadow-md transition-all hover:shadow-lg"
              >
                <StopCircle className="w-5 h-5" />
              </Button>
            ) : (
              <Button 
                onClick={sendMessage} 
                disabled={(!input.trim() && attachedFiles.length === 0) || uploading} 
                size="icon"
                className="rounded-xl h-11 w-11 sm:h-12 sm:w-12 bg-gray-900 hover:bg-gray-800 shadow-md transition-all hover:shadow-lg disabled:opacity-50 disabled:shadow-none"
              >
                <Send className="w-5 h-5" />
              </Button>
            )}
          </div>
          
          {/* Keyboard shortcuts */}
          <div className="flex items-center justify-between mt-2.5 sm:mt-3 text-[11px] sm:text-xs text-gray-400">
            <span>Enter로 전송, Shift+Enter로 줄바꿈</span>
            <span>{attachedFiles.length > 0 && `${attachedFiles.length}개 파일 첨부됨`}</span>
          </div>
        </div>
      </div>
    </div>
  )
}