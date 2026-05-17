import { useState, useCallback } from 'react'
import { useDropzone } from 'react-dropzone'
import { PDFDocument } from 'pdf-lib'
import { DragDropContext, Droppable, Draggable, DropResult } from '@hello-pangea/dnd'
import { motion, AnimatePresence } from 'framer-motion'

interface ImageFile {
  id: string
  file: File
  preview: string
  name: string
}

function App() {
  const [images, setImages] = useState<ImageFile[]>([])
  const [isConverting, setIsConverting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const processFile = async (file: File): Promise<File> => {
    // Check if it's a HEIC file
    if (file.type === 'image/heic' || file.name.toLowerCase().endsWith('.heic')) {
      try {
        const heic2any = (await import('heic2any')).default
        const convertedBlob = await heic2any({
          blob: file,
          toType: 'image/jpeg',
          quality: 0.9
        }) as Blob
        return new File([convertedBlob], file.name.replace(/\.heic$/i, '.jpg'), { type: 'image/jpeg' })
      } catch (err) {
        console.error('Failed to convert HEIC:', err)
        throw new Error(`Failed to convert HEIC file: ${file.name}`)
      }
    }
    return file
  }

  const onDrop = useCallback(async (acceptedFiles: File[]) => {
    setError(null)
    
    const processedFiles = await Promise.all(
      acceptedFiles.map(async (file) => {
        try {
          const processedFile = await processFile(file)
          return {
            id: `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
            file: processedFile,
            preview: URL.createObjectURL(processedFile),
            name: file.name
          }
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Failed to process file')
          return null
        }
      })
    )

    const validFiles = processedFiles.filter((f): f is ImageFile => f !== null)
    setImages(prev => [...prev, ...validFiles])
  }, [])

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: {
      'image/*': ['.png', '.jpg', '.jpeg', '.gif', '.webp', '.heic', '.bmp', '.tiff']
    }
  })

  const removeImage = (id: string) => {
    setImages(prev => {
      const imageToRemove = prev.find(img => img.id === id)
      if (imageToRemove) {
        URL.revokeObjectURL(imageToRemove.preview)
      }
      return prev.filter(img => img.id !== id)
    })
  }

  const clearAll = () => {
    images.forEach(img => URL.revokeObjectURL(img.preview))
    setImages([])
    setError(null)
  }

  const onDragEnd = (result: DropResult) => {
    if (!result.destination) return

    const items = Array.from(images)
    const [reorderedItem] = items.splice(result.source.index, 1)
    items.splice(result.destination.index, 0, reorderedItem)

    setImages(items)
  }

  const convertToPDF = async () => {
    if (images.length === 0) return

    setIsConverting(true)
    setError(null)

    try {
      const pdfDoc = await PDFDocument.create()

      for (const imageFile of images) {
        const imageBytes = await imageFile.file.arrayBuffer()
        
        let image
        const fileType = imageFile.file.type.toLowerCase()
        
        if (fileType === 'image/png') {
          image = await pdfDoc.embedPng(imageBytes)
        } else if (fileType === 'image/jpeg' || fileType === 'image/jpg') {
          image = await pdfDoc.embedJpg(imageBytes)
        } else {
          // For other formats, convert to PNG via canvas
          const img = new Image()
          img.crossOrigin = 'anonymous'
          
          await new Promise((resolve, reject) => {
            img.onload = resolve
            img.onerror = reject
            img.src = imageFile.preview
          })

          const canvas = document.createElement('canvas')
          canvas.width = img.width
          canvas.height = img.height
          const ctx = canvas.getContext('2d')!
          ctx.drawImage(img, 0, 0)

          const pngDataUrl = canvas.toDataURL('image/png')
          const pngBase64 = pngDataUrl.split(',')[1]
          const pngBytes = Uint8Array.from(atob(pngBase64), c => c.charCodeAt(0))
          image = await pdfDoc.embedPng(pngBytes)
        }

        const page = pdfDoc.addPage([image.width, image.height])
        page.drawImage(image, {
          x: 0,
          y: 0,
          width: image.width,
          height: image.height,
        })
      }

      const pdfBytes = await pdfDoc.save()
      const blob = new Blob([pdfBytes], { type: 'application/pdf' })
      const url = URL.createObjectURL(blob)

      const link = document.createElement('a')
      link.href = url
      link.download = 'converted-images.pdf'
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
      URL.revokeObjectURL(url)
    } catch (err) {
      console.error('Conversion failed:', err)
      setError(err instanceof Error ? err.message : 'Failed to convert images to PDF')
    } finally {
      setIsConverting(false)
    }
  }

  return (
    <div className="min-h-screen bg-[var(--background)] text-[var(--foreground)]">
      <div className="max-w-4xl mx-auto px-4 py-8">
        {/* Header */}
        <header className="text-center mb-8">
          <h1 className="text-4xl font-bold mb-2 bg-gradient-to-r from-blue-500 to-cyan-500 bg-clip-text text-transparent">
            PNG to PDF Converter
          </h1>
          <p className="text-[var(--muted-foreground)]">
            Drop your images, reorder them, and convert to PDF
          </p>
        </header>

        {/* Error Message */}
        <AnimatePresence>
          {error && (
            <motion.div
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="mb-4 p-4 bg-red-500/10 border border-red-500/20 rounded-lg text-red-500 text-center"
            >
              {error}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Dropzone */}
        <div
          {...getRootProps()}
          className={`
            border-2 border-dashed rounded-xl p-8 text-center cursor-pointer
            transition-all duration-200 mb-6
            ${isDragActive 
              ? 'border-[var(--primary)] bg-[var(--primary)]/5' 
              : 'border-[var(--border)] hover:border-[var(--primary)] hover:bg-[var(--primary)]/5'
            }
          `}
        >
          <input {...getInputProps()} />
          <div className="flex flex-col items-center gap-3">
            <svg 
              className="w-12 h-12 text-[var(--muted-foreground)]" 
              fill="none" 
              viewBox="0 0 24 24" 
              stroke="currentColor"
            >
              <path 
                strokeLinecap="round" 
                strokeLinejoin="round" 
                strokeWidth={1.5} 
                d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" 
              />
            </svg>
            <div>
              <p className="text-lg font-medium">
                {isDragActive ? 'Drop images here...' : 'Drag & drop images here'}
              </p>
              <p className="text-sm text-[var(--muted-foreground)] mt-1">
                or click to select files (PNG, JPG, HEIC, WebP, etc.)
              </p>
            </div>
          </div>
        </div>

        {/* Image List */}
        {images.length > 0 && (
          <div className="mb-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-semibold">
                {images.length} {images.length === 1 ? 'image' : 'images'} selected
              </h2>
              <button
                onClick={clearAll}
                className="text-sm text-[var(--muted-foreground)] hover:text-[var(--destructive)] transition-colors"
              >
                Clear all
              </button>
            </div>

            <DragDropContext onDragEnd={onDragEnd}>
              <Droppable droppableId="images">
                {(provided) => (
                  <div
                    {...provided.droppableProps}
                    ref={provided.innerRef}
                    className="space-y-2"
                  >
                    <AnimatePresence>
                      {images.map((image, index) => (
                        <Draggable key={image.id} draggableId={image.id} index={index}>
                          {(provided, snapshot) => (
                            <motion.div
                              ref={provided.innerRef}
                              {...provided.draggableProps}
                              {...provided.dragHandleProps}
                              initial={{ opacity: 0, scale: 0.9 }}
                              animate={{ opacity: 1, scale: 1 }}
                              exit={{ opacity: 0, scale: 0.9 }}
                              className={`
                                flex items-center gap-4 p-3 rounded-lg
                                bg-[var(--card)] border border-[var(--border)]
                                ${snapshot.isDragging ? 'shadow-lg ring-2 ring-[var(--primary)]' : ''}
                              `}
                            >
                              <div className="flex items-center gap-2 text-[var(--muted-foreground)]">
                                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 8h16M4 16h16" />
                                </svg>
                                <span className="text-sm font-medium w-6">{index + 1}</span>
                              </div>
                              <img
                                src={image.preview}
                                alt={image.name}
                                className="w-12 h-12 object-cover rounded"
                              />
                              <span className="flex-1 truncate text-sm">{image.name}</span>
                              <button
                                onClick={() => removeImage(image.id)}
                                className="p-2 text-[var(--muted-foreground)] hover:text-[var(--destructive)] transition-colors"
                              >
                                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                                </svg>
                              </button>
                            </motion.div>
                          )}
                        </Draggable>
                      ))}
                    </AnimatePresence>
                    {provided.placeholder}
                  </div>
                )}
              </Droppable>
            </DragDropContext>

            <p className="text-sm text-[var(--muted-foreground)] mt-3 text-center">
              Drag images to reorder them in the PDF
            </p>
          </div>
        )}

        {/* Convert Button */}
        <button
          onClick={convertToPDF}
          disabled={images.length === 0 || isConverting}
          className={`
            w-full py-4 px-6 rounded-xl font-semibold text-lg
            transition-all duration-200
            ${images.length === 0 || isConverting
              ? 'bg-[var(--muted)] text-[var(--muted-foreground)] cursor-not-allowed'
              : 'bg-[var(--primary)] text-[var(--primary-foreground)] hover:opacity-90 active:scale-[0.98]'
            }
          `}
        >
          {isConverting ? (
            <span className="flex items-center justify-center gap-2">
              <svg className="w-5 h-5 animate-spin" viewBox="0 0 24 24" fill="none">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
              </svg>
              Converting...
            </span>
          ) : (
            `Convert ${images.length > 0 ? images.length : ''} ${images.length === 1 ? 'Image' : 'Images'} to PDF`
          )}
        </button>

        {/* Footer */}
        <footer className="mt-12 text-center text-sm text-[var(--muted-foreground)]">
          <p>All conversions happen locally in your browser. No files are uploaded to any server.</p>
        </footer>
      </div>
    </div>
  )
}

export default App
